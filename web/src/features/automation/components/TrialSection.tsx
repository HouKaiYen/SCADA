import { useEffect, useRef, useState } from 'react';
import { describe } from '../model/rule-catalog';
import {
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import {
  dispatches,
  notices,
  evaluate,
  type Evaluation,
  type NodeResult,
  type RuleGraph,
  type Timers,
  type Truth,
} from '../model/rule-graph';

type Unavailable = 'unavailable';
const unavailable: Unavailable = 'unavailable';

type TrialInputs = {
  readonly points: Readonly<Record<string, number | Unavailable>>;
  readonly alarms: Readonly<Record<string, Truth>>;
  /** 時段節點：依目前時間、強制成立、強制不成立 */
  readonly windows: Readonly<Record<string, 'clock' | 'on' | 'off'>>;
};

const alarmKey = (source: string, id: string) => `${source}:${id}`;

/** 試算預設值：有狀態的點位取第一個狀態，數值點位為 0，警報未發生。 */
export function demoInputs(
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
): TrialInputs {
  const points: Record<string, number> = {};
  for (const { config } of graph.nodes)
    if (config.kind === 'point' && config.pointId)
      points[config.pointId] =
        catalog.point(config.pointId)?.states?.[0]?.value ?? 0;
  return { points, alarms: {}, windows: {} };
}

export function evaluateTrial(
  graph: RuleGraph,
  inputs: TrialInputs,
  timers: Timers,
  now = new Date(),
): Evaluation {
  return evaluate(
    graph,
    {
      point: (id) => {
        // 試算中才加入的點位先以 0 計算
        if (!(id in inputs.points)) return 0;
        const value = inputs.points[id];
        return value === unavailable ? undefined : value;
      },
      alarm: (source, id) => {
        const key = alarmKey(source, id);
        return key in inputs.alarms ? inputs.alarms[key] : false;
      },
      now,
      window: (nodeId) => {
        const mode = inputs.windows[nodeId];
        return mode === 'on' ? true : mode === 'off' ? false : undefined;
      },
    },
    timers,
  );
}

type LogEntry = { readonly time: string; readonly text: string };

/** 試算：手動指定輸入，每秒重新計算，列出會送出的動作；不送出任何控制。 */
export function TrialSection({
  catalog,
  graph,
  onResults,
}: {
  catalog: ControlTargetCatalog;
  graph: RuleGraph;
  onResults: (results: Readonly<Record<string, NodeResult>>) => void;
}) {
  const [inputs, setInputs] = useState(() => demoInputs(catalog, graph));
  const [log, setLog] = useState<readonly LogEntry[]>([]);
  const last = useRef<Evaluation | undefined>(undefined);

  useEffect(() => {
    const tick = () => {
      const previous = last.current;
      const next = evaluateTrial(graph, inputs, previous?.timers ?? {});
      last.current = next;
      onResults(next.results);
      if (!previous) return;
      const sent = dispatches(graph, previous.results, next.results);
      const noted = notices(graph, previous.results, next.results);
      if (sent.length + noted.length === 0) return;
      const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
      setLog((entries) =>
        [
          ...sent.map((item) => ({
            time,
            text: `${item.when === 'onTrue' ? '成立' : '解除'}：${
              catalog.point(item.pointId)?.label ?? item.pointId
            }${item.arming ? ' 警報開關' : ''} → ${valueText(catalog, item.pointId, item.value, item.arming)}`,
          })),
          ...noted.map((item) => ({
            time,
            text: item.level
              ? `${item.when === 'onTrue' ? `產生${item.level}警報` : '警報恢復'}：${item.text}（由連動觸發）`
              : `寫入操作紀錄：${item.text}（${item.when === 'onTrue' ? '成立' : '解除'}，由連動觸發）`,
          })),
          ...entries,
        ].slice(0, 20),
      );
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [catalog, graph, inputs, onResults]);

  const pointIds = [
    ...new Set(
      graph.nodes.flatMap(({ config }) =>
        config.kind === 'point' && config.pointId ? [config.pointId] : [],
      ),
    ),
  ];
  const alarms = graph.nodes.flatMap(({ config }) =>
    config.kind === 'alarm' && config.id ? [config] : [],
  );
  const windows = graph.nodes.flatMap((node) =>
    node.config.kind === 'time' ? [{ id: node.id, config: node.config }] : [],
  );

  return (
    <section className="rule-trial" aria-label="試算">
      <h4>試算</h4>
      <p className="hint">
        指定輸入看規則如何反應；試算不會控制現場設備。持續與延後解除依實際秒數計時。
      </p>
      <div className="rule-trial__inputs">
        {pointIds.map((pointId) => {
          const point = catalog.point(pointId);
          const value = inputs.points[pointId];
          const setValue = (next: number | Unavailable) =>
            setInputs({
              ...inputs,
              points: { ...inputs.points, [pointId]: next },
            });
          return (
            <label key={pointId} className="rule-field">
              <span>{point?.label ?? pointId}</span>
              {point?.states ? (
                <select
                  value={
                    value === unavailable ? unavailable : String(value ?? '')
                  }
                  onChange={(event) =>
                    setValue(
                      event.target.value === unavailable
                        ? unavailable
                        : Number(event.target.value),
                    )
                  }
                >
                  {point.states.map((state) => (
                    <option key={state.value} value={state.value}>
                      {state.text}
                    </option>
                  ))}
                  <option value={unavailable}>資料不可用</option>
                </select>
              ) : (
                <span className="rule-field__inline">
                  <input
                    type="number"
                    step="any"
                    value={value === unavailable ? '' : (value ?? '')}
                    placeholder="資料不可用"
                    onChange={(event) =>
                      setValue(
                        event.target.value === ''
                          ? unavailable
                          : Number(event.target.value),
                      )
                    }
                  />
                  {point?.unit}
                </span>
              )}
            </label>
          );
        })}
        {alarms.map((config) => {
          const key = alarmKey(config.source, config.id);
          const value = key in inputs.alarms ? inputs.alarms[key] : false;
          return (
            <label key={key} className="rule-field">
              <span>{describe(catalog, config).replace(/ 發生中$/, '')}</span>
              <select
                value={value === undefined ? unavailable : String(value)}
                onChange={(event) =>
                  setInputs({
                    ...inputs,
                    alarms: {
                      ...inputs.alarms,
                      [key]:
                        event.target.value === unavailable
                          ? undefined
                          : event.target.value === 'true',
                    },
                  })
                }
              >
                <option value="false">未發生</option>
                <option value="true">發生中</option>
                <option value={unavailable}>資料不可用</option>
              </select>
            </label>
          );
        })}
        {windows.map(({ id, config }) => (
          <label key={id} className="rule-field">
            <span>時段 {describe(catalog, config)}</span>
            <select
              value={inputs.windows[id] ?? 'clock'}
              onChange={(event) =>
                setInputs({
                  ...inputs,
                  windows: {
                    ...inputs.windows,
                    [id]: event.target.value as 'clock' | 'on' | 'off',
                  },
                })
              }
            >
              <option value="clock">依目前時間</option>
              <option value="on">視為在時段內</option>
              <option value="off">視為不在時段內</option>
            </select>
          </label>
        ))}
        {pointIds.length + alarms.length + windows.length === 0 && (
          <p className="hint">規則還沒有輸入。</p>
        )}
      </div>
      <h5>會送出的動作與紀錄</h5>
      <ol className="rule-trial__log" aria-live="polite">
        {log.map((entry, index) => (
          <li key={index}>
            <time>{entry.time}</time> {entry.text}
          </li>
        ))}
        {log.length === 0 && (
          <li className="hint">
            目前沒有動作。條件由不成立變成立（或解除）時才會送出。
          </li>
        )}
      </ol>
    </section>
  );
}

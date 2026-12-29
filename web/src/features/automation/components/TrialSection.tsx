import { describe } from '../model/rule-catalog';
import type { ControlTargetCatalog } from '@/features/control-targets';
import { useRuleTrial } from '../hooks/use-rule-trial';
import type { NodeResult, RuleGraph } from '../model/rule-graph';
import { alarmKey, unavailable } from '../model/trial';

type Unavailable = typeof unavailable;

/** 試算：手動指定輸入，每秒由伺服器重新判斷，列出會送出的動作；不送出任何控制。 */
export function TrialSection({
  ruleId,
  catalog,
  graph,
  onResults,
}: {
  ruleId: string;
  catalog: ControlTargetCatalog;
  graph: RuleGraph;
  onResults: (results: Readonly<Record<string, NodeResult>>) => void;
}) {
  const { inputs, setInputs, log, failure } = useRuleTrial(
    ruleId,
    catalog,
    graph,
    onResults,
  );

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
      {failure && <p role="alert">{failure}</p>}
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

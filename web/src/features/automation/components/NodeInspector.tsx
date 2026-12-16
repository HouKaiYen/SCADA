import { useId } from 'react';
import { describe, kindNames } from '../model/rule-catalog';
import { type ControlTargetCatalog } from '@/features/control-targets';
import {
  connect,
  connectProblem,
  inputType,
  inputsOf,
  nodeById,
  outputsOf,
  type NodeConfig,
  type RuleGraph,
  type RuleNode,
} from '../model/rule-graph';
import {
  ActionFields,
  AlarmSelect,
  CompareFields,
  NoticeFields,
  PointSelect,
  SecondsInput,
  TimeFields,
} from '@/features/control-targets';

/** 選取節點的設定：內容與輸入連線（也可不拖曳、以選單接線）。 */
export function NodeInspector({
  catalog,
  graph,
  node,
  readOnly,
  onChange,
  onRemove,
}: {
  catalog: ControlTargetCatalog;
  graph: RuleGraph;
  node: RuleNode;
  readOnly: boolean;
  onChange: (next: RuleGraph) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const { config } = node;
  const set = (next: NodeConfig) =>
    onChange({
      ...graph,
      nodes: graph.nodes.map((item) =>
        item.id === node.id ? { ...item, config: next } : item,
      ),
    });
  const name = (nodeId: string) => {
    const item = nodeById(graph, nodeId);
    return item
      ? `${kindNames[item.config.kind]}：${describe(catalog, item.config)}`
      : '';
  };
  const inputs = inputsOf(graph, node.id);
  const candidates = graph.nodes.filter(
    (item) => !connectProblem(graph, item.id, node.id),
  );
  const comparedPoint = (() => {
    const source = nodeById(graph, inputs[0] ?? '');
    return source?.config.kind === 'point' ? source.config.pointId : '';
  })();

  return (
    <fieldset className="rule-inspector__body" disabled={readOnly}>
      <h4>{kindNames[config.kind]}</h4>
      {config.kind === 'point' && (
        <PointSelect
          catalog={catalog}
          value={config.pointId}
          onChange={(pointId) => set({ ...config, pointId })}
        />
      )}
      {config.kind === 'alarm' && (
        <AlarmSelect
          catalog={catalog}
          source={config.source}
          value={config.id}
          onChange={(next) => set({ ...config, ...next })}
        />
      )}
      {config.kind === 'time' && (
        <TimeFields
          days={config.days}
          from={config.from}
          to={config.to}
          onChange={(next) => set({ ...config, ...next })}
        />
      )}
      {config.kind === 'compare' &&
        (comparedPoint ? (
          <CompareFields
            catalog={catalog}
            pointId={comparedPoint}
            op={config.op}
            value={config.value}
            value2={config.value2}
            onChange={(next) => set({ ...config, ...next })}
          />
        ) : (
          <p className="hint">先接上一個點位，才能設定比較值。</p>
        ))}
      {(config.kind === 'sustain' || config.kind === 'offDelay') && (
        <SecondsInput
          label={config.kind === 'sustain' ? '連續成立' : '解除後再維持'}
          value={config.seconds}
          onChange={(seconds) => set({ ...config, seconds })}
        />
      )}
      {config.kind === 'notify' && (
        <>
          <NoticeFields
            value={config}
            onChange={(next) => set({ ...config, ...next })}
          />
          <p className="hint">
            成立時產生警報（標示「由連動觸發」與規則名稱），解除時警報恢復；兩者都會寫入操作紀錄。
          </p>
        </>
      )}
      {config.kind === 'action' && (
        <ActionFields
          catalog={catalog}
          action={config}
          onChange={(next) => set({ ...config, ...next })}
        />
      )}
      {(config.kind === 'and' ||
        config.kind === 'or' ||
        config.kind === 'not') && (
        <p className="hint">
          {config.kind === 'and'
            ? '所有輸入都成立時成立；任一不成立即不成立。'
            : config.kind === 'or'
              ? '任一輸入成立時成立。'
              : '輸入成立時為不成立，反之亦然。'}
          輸入資料不可用時結果為「資料不可用」，規則不會動作。
        </p>
      )}

      {inputType(config.kind) && (
        <div className="rule-inspector__links">
          <h5>輸入</h5>
          <ul>
            {inputs.map((from) => (
              <li key={from}>
                {name(from)}
                {!readOnly && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      onChange({
                        ...graph,
                        edges: graph.edges.filter(
                          (edge) =>
                            !(edge.from === from && edge.to === node.id),
                        ),
                      })
                    }
                  >
                    斷開
                  </button>
                )}
              </li>
            ))}
            {inputs.length === 0 && <li className="hint">尚未接上</li>}
          </ul>
          {!readOnly && candidates.length > 0 && (
            <span className="rule-field">
              <label htmlFor={id}>接上輸入</label>
              <select
                id={id}
                value=""
                onChange={(event) => {
                  if (event.target.value)
                    onChange(connect(graph, event.target.value, node.id));
                }}
              >
                <option value="">選擇節點…</option>
                {candidates.map((item) => (
                  <option key={item.id} value={item.id}>
                    {name(item.id)}
                  </option>
                ))}
              </select>
            </span>
          )}
        </div>
      )}
      {outputsOf(graph, node.id).length > 0 && (
        <div className="rule-inspector__links">
          <h5>輸出到</h5>
          <ul>
            {outputsOf(graph, node.id).map((to) => (
              <li key={to}>{name(to)}</li>
            ))}
          </ul>
        </div>
      )}
      {!readOnly && (
        <button type="button" className="danger" onClick={onRemove}>
          刪除節點
        </button>
      )}
    </fieldset>
  );
}

import { useCallback, useId, useState } from 'react';
import { useRuleDraft } from '../hooks/use-rule-draft';
import { fitCompares } from '../model/rule-catalog';
import {
  targetValid,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import {
  fromForm,
  toForm,
  validate,
  type GraphProblem,
  type NodeResult,
  type RuleGraph,
} from '../model/rule-graph';
import { createNodeId, sameGraph, type AutomationRule } from '../model/rule';
import { RuleCanvas } from './RuleCanvas';
import { RuleEditorActions } from './RuleEditorActions';
import { RuleFormEditor } from './RuleFormEditor';
import { TrialSection } from './TrialSection';

type View = 'form' | 'nodes';

export type RuleSaveRequest = {
  readonly name: string;
  readonly graph: RuleGraph;
  readonly publish: boolean;
  readonly revision: number;
  /** 草稿需要先儲存 */
  readonly unsaved: boolean;
};

export type RuleSaveOutcome = {
  readonly done: boolean;
  /** 伺服器發布檢查的問題 */
  readonly problems: readonly GraphProblem[];
};

/** 即時狀態轉成節點圖上的標示。 */
const liveResults = (
  state: NonNullable<AutomationRule['state']>,
): Record<string, NodeResult> =>
  Object.fromEntries(
    Object.entries(state.results).map(([id, value]) => [
      id,
      { value: value ?? undefined, remaining: state.remaining[id] },
    ]),
  );

/** 一條連動規則的編輯：表單與節點兩種檢視編輯同一份規則，可試算、儲存草稿與發布。 */
export function RuleEditor({
  catalog,
  rule,
  readOnly,
  canToggle,
  busy,
  onSave,
  onEnabled,
  onDelete,
}: {
  catalog: ControlTargetCatalog;
  rule: AutomationRule;
  readOnly: boolean;
  canToggle: boolean;
  busy: boolean;
  onSave: (request: RuleSaveRequest) => Promise<RuleSaveOutcome>;
  onEnabled: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  const nameId = useId();
  const [view, setView] = useState<View>(() =>
    toForm(rule.draft) ? 'form' : 'nodes',
  );
  // 每次切回表單重新由圖投影
  const [formKey, setFormKey] = useState(0);
  const [trial, setTrial] = useState(false);
  const [results, setResults] =
    useState<Readonly<Record<string, NodeResult>>>();
  const [saved, setSaved] = useState('');
  const [rejected, setRejected] = useState<readonly GraphProblem[]>([]);
  const { revision, name, setName, graph, setGraph, dirty, unsaved } =
    useRuleDraft({
      rule,
      catalog,
      readOnly,
      onReplaced: () => setFormKey((key) => key + 1),
    });

  const problems = validate(
    graph,
    (id) => Boolean(catalog.point(id)),
    (pointId, arming) => targetValid(catalog, pointId, arming),
  );
  const shownProblems = [
    ...problems,
    ...rejected.filter(
      (problem) =>
        !problems.some(
          (item) =>
            item.nodeId === problem.nodeId && item.text === problem.text,
        ),
    ),
  ];
  const form = view === 'form' ? toForm(graph) : undefined;
  const live =
    rule.state &&
    rule.published &&
    sameGraph(graph, fitCompares(rule.published, catalog))
      ? liveResults(rule.state)
      : undefined;
  const onResults = useCallback(
    (next: Readonly<Record<string, NodeResult>>) => setResults(next),
    [],
  );

  function change(next: RuleGraph) {
    setGraph(fitCompares(next, catalog));
    setSaved('');
    setRejected([]);
  }

  async function save(publish: boolean) {
    setSaved('');
    setRejected([]);
    // 伺服器會去掉名稱前後空白
    setName(name.trim());
    const outcome = await onSave({
      name: name.trim(),
      graph,
      publish,
      revision,
      unsaved,
    });
    setRejected(outcome.problems);
    if (outcome.done) setSaved(publish ? '已發布。' : '已儲存草稿。');
  }

  return (
    <section className="panel rule-editor" aria-label={`連動規則：${name}`}>
      <div className="rule-editor__head">
        <span className="rule-field rule-editor__name">
          <label htmlFor={nameId}>規則名稱</label>
          <input
            id={nameId}
            value={name}
            readOnly={readOnly}
            onChange={(event) => {
              setName(event.target.value);
              setSaved('');
            }}
          />
        </span>
        <div className="segmented" role="group" aria-label="檢視">
          <button
            type="button"
            aria-pressed={view === 'form'}
            onClick={() => {
              setView('form');
              setFormKey((key) => key + 1);
            }}
          >
            表單
          </button>
          <button
            type="button"
            aria-pressed={view === 'nodes'}
            onClick={() => setView('nodes')}
          >
            節點
          </button>
        </div>
        {!readOnly && (
          <label className="rule-editor__trial">
            <input
              type="checkbox"
              checked={trial}
              onChange={(event) => {
                setTrial(event.target.checked);
                if (!event.target.checked) setResults(undefined);
              }}
            />
            試算
          </label>
        )}
      </div>

      {(rule.pausedReason || rule.state?.reason) && (
        <p className="hint" role="status">
          {(!rule.enabled && rule.pausedReason) || rule.state?.reason}
        </p>
      )}

      {view === 'form' &&
        (form ? (
          <RuleFormEditor
            key={formKey}
            catalog={catalog}
            initial={form}
            readOnly={readOnly}
            onChange={(next) => change(fromForm(next, createNodeId))}
          />
        ) : (
          <div className="rule-form-unavailable">
            <p>
              此規則的結構無法以表單表示（例如同一個點位接到多個比較、或一個判斷接到不同的動作），請在節點檢視編輯。
            </p>
            <button type="button" onClick={() => setView('nodes')}>
              改用節點檢視
            </button>
          </div>
        ))}
      {view === 'nodes' && (
        <RuleCanvas
          catalog={catalog}
          graph={graph}
          onChange={change}
          readOnly={readOnly}
          results={trial ? results : live}
          problems={shownProblems}
        />
      )}

      {trial && !readOnly && (
        <TrialSection
          ruleId={rule.id}
          catalog={catalog}
          graph={graph}
          onResults={onResults}
        />
      )}

      {!readOnly && (
        <>
          {shownProblems.length > 0 && (
            <div className="rule-problems" role="status">
              <strong>發布前需處理 {shownProblems.length} 個問題</strong>
              {view === 'form' && <span>（切到節點檢視可看到標示位置）</span>}
              <ul>
                {shownProblems.slice(0, 6).map((problem, index) => (
                  <li key={index}>{problem.text}</li>
                ))}
              </ul>
            </div>
          )}
          <RuleEditorActions
            rule={rule}
            name={name}
            unsaved={unsaved}
            blocked={problems.length > 0}
            busy={busy}
            canToggle={canToggle}
            status={dirty ? '未儲存' : saved}
            onSave={(publish) => void save(publish)}
            onEnabled={onEnabled}
            onDelete={onDelete}
          />
        </>
      )}
    </section>
  );
}

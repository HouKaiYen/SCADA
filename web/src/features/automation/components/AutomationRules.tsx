import { useState } from 'react';
import { describe, groupOfKind } from '../model/rule-catalog';
import {
  loadCatalog,
  type ControlTargetCatalog,
  targetValid,
} from '@/features/control-targets';
import { isActionKind, type RuleGraph } from '../model/rule-graph';
import { currentActor } from '@/features/auth';
import {
  emptyRule,
  hasDraft,
  loadPaused,
  loadToggles,
  recordToggle,
  loadRules,
  savePaused,
  saveRules,
  type AutomationRule,
} from '../api/rule-store';
import { RuleEditor } from './RuleEditor';
import { VirtualButtonsSection } from './VirtualButtonsSection';
import { demoInputs, evaluateTrial } from './TrialSection';
import './automation.css';

function summary(
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
  group: 'input' | 'action',
) {
  const items = graph.nodes
    .filter(({ config }) => groupOfKind(config.kind) === group)
    .map(({ config }) => describe(catalog, config));
  return items.length ? items.join('、') : '—';
}

/** 規則目前的狀態（預覽以示範值計算）。 */
function statusOf(
  catalog: ControlTargetCatalog,
  rule: AutomationRule,
  paused: boolean,
) {
  if (!rule.published) return '未發布';
  if (!rule.enabled) return '停用';
  if (paused) return '全部暫停';
  const graph = rule.published;
  if (
    graph.nodes.some(
      ({ config }) =>
        config.kind === 'action' &&
        !targetValid(catalog, config.pointId, config.arming),
    )
  )
    return '對象無效';
  const { results } = evaluateTrial(graph, demoInputs(catalog, graph), {});
  const values = graph.nodes
    .filter(({ config }) => isActionKind(config.kind))
    .map(({ id }) => results[id]?.value);
  if (values.includes(undefined)) return '資料不可用';
  return values.includes(true) ? '成立' : '未成立';
}

const timeText = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

/** 連動頁：規則清單與選取規則的編輯。 */
export function AutomationRules({
  editing,
  canToggle = true,
  initialRuleId,
}: {
  editing: boolean;
  /** 可開關連動（工程人員與有「開關連動」權的帳號，含連動總開關） */
  canToggle?: boolean;
  /** 一開始選取的規則（例如從虛擬按鍵建立連動後跳過來） */
  initialRuleId?: string;
}) {
  const [catalog] = useState(loadCatalog);
  const [rules, setRules] = useState(loadRules);
  const [selected, setSelected] = useState<string | undefined>(
    () => rules.find(({ id }) => id === initialRuleId)?.id ?? rules[0]?.id,
  );
  const rule = rules.find(({ id }) => id === selected);
  const [paused, setPaused] = useState(loadPaused);
  const [notice, setNotice] = useState('');
  const [toggles, setToggles] = useState(loadToggles);

  function setEnabled(target: AutomationRule, enabled: boolean) {
    update(
      rules.map((item) =>
        item.id === target.id ? { ...item, enabled } : item,
      ),
    );
    setToggles(recordToggle(target.name, enabled ? '啟用' : '停用'));
    setNotice(
      `${currentActor()} 已${enabled ? '啟用' : '停用'}「${target.name}」，已寫入操作紀錄。`,
    );
  }

  function update(next: AutomationRule[]) {
    setRules(next);
    saveRules(next);
  }

  return (
    <div className="automation">
      <VirtualButtonsSection
        editing={editing}
        onOpenRule={(id) => {
          setRules(loadRules());
          setSelected(id);
        }}
      />
      <section className="panel">
        <div className="automation__head">
          <h2>連動規則</h2>
          {editing && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                const next = emptyRule(`新連動 ${rules.length + 1}`);
                update([...rules, next]);
                setSelected(next.id);
              }}
            >
              ＋ 新增連動
            </button>
          )}
        </div>
        <div className="automation__master" data-paused={paused || undefined}>
          {canToggle ? (
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={!paused}
                onChange={(event) => {
                  const next = !event.target.checked;
                  if (
                    next &&
                    !window.confirm(
                      '暫停所有連動？暫停期間所有規則都不會執行，該執行時會寫入「未執行：連動全部暫停」紀錄。',
                    )
                  )
                    return;
                  setPaused(next);
                  savePaused(next);
                  setToggles(
                    recordToggle('連動總開關', next ? '全部暫停' : '恢復運作'),
                  );
                  setNotice(
                    `${currentActor()} 已${next ? '暫停所有連動' : '恢復所有連動'}，已寫入操作紀錄。`,
                  );
                }}
              />
              連動總開關：{paused ? '全部暫停' : '運作中'}
            </label>
          ) : (
            <span>連動總開關：{paused ? '全部暫停' : '運作中'}</span>
          )}
          {paused && (
            <small>
              暫停期間所有規則都不執行，恢復後依當下狀態判斷，不補做。
            </small>
          )}
          <output aria-live="polite">{notice}</output>
        </div>
        <p className="hint">
          當輸入（點位、警報、時段）符合條件時自動控制其他設備；條件解除時可自動復原。手動、排程與連動的控制以最後一次為準。
        </p>
        <table className="automation__table">
          <thead>
            <tr>
              <th scope="col">啟用</th>
              <th scope="col">名稱</th>
              <th scope="col">輸入</th>
              <th scope="col">動作</th>
              <th scope="col">目前狀態</th>
              <th scope="col">最後觸發</th>
              <th scope="col">發布</th>
            </tr>
          </thead>
          <tbody>
            {rules.map((item) => {
              const status = statusOf(catalog, item, paused);
              return (
                <tr
                  key={item.id}
                  data-selected={item.id === selected || undefined}
                >
                  <td>
                    {item.published ? (
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={`啟用「${item.name}」`}
                        checked={item.enabled}
                        disabled={!canToggle}
                        onChange={(event) =>
                          setEnabled(item, event.target.checked)
                        }
                      />
                    ) : (
                      <small title="發布後才能啟用">—</small>
                    )}
                  </td>
                  <th scope="row">
                    <button
                      type="button"
                      className="link-button"
                      aria-pressed={item.id === selected}
                      onClick={() => setSelected(item.id)}
                    >
                      {item.name}
                    </button>
                  </th>
                  <td>{summary(catalog, item.draft, 'input')}</td>
                  <td>{summary(catalog, item.draft, 'action')}</td>
                  <td>
                    <span className="automation__status" data-status={status}>
                      {status}
                    </span>
                  </td>
                  <td>{timeText(item.lastTriggered)}</td>
                  <td>
                    {!item.published
                      ? '草稿'
                      : hasDraft(item)
                        ? '已發布・有未發布的草稿'
                        : '已發布'}
                  </td>
                </tr>
              );
            })}
            {rules.length === 0 && (
              <tr>
                <td colSpan={7}>尚未建立連動規則。</td>
              </tr>
            )}
          </tbody>
        </table>
        <details className="automation__toggles" open={toggles.length > 0}>
          <summary>開關紀錄（{toggles.length}）</summary>
          {toggles.length === 0 ? (
            <p className="hint">尚無開關紀錄。</p>
          ) : (
            <ol>
              {toggles.slice(0, 10).map((record, index) => (
                <li key={index}>
                  <time>{timeText(record.time)}</time>
                  <strong>{record.actor}</strong>
                  {record.action}
                  <span>
                    {record.target === '連動總開關'
                      ? '所有連動（總開關）'
                      : `「${record.target}」`}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </details>
      </section>
      {rule && (
        <RuleEditor
          key={rule.id}
          catalog={catalog}
          rule={rule}
          readOnly={!editing}
          onSave={(next) =>
            update(rules.map((item) => (item.id === next.id ? next : item)))
          }
          onDelete={() => {
            const next = rules.filter(({ id }) => id !== rule.id);
            update(next);
            setSelected(next[0]?.id);
          }}
        />
      )}
    </div>
  );
}

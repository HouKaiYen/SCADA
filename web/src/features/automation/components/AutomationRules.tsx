import { useMemo, useState, type ReactNode } from 'react';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { currentActor, grantsQuery, sessionQuery } from '@/features/auth';
import {
  loadCatalog,
  targetValid,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { useAlarmGroups } from '@/features/alarms';
import {
  pageScreensQuery,
  siteInfo,
  useServerEquipment,
} from '@/features/equipment';
import { buttonsQuery, groupsQuery } from '@/features/virtual-buttons';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  automationSwitchQuery,
  deleteRule,
  isStale,
  publishProblems,
  publishRule,
  ruleFailure,
  rulesQuery,
  saveRuleDraft,
  setAutomationPaused,
  setRuleEnabled,
} from '../api/rule-api';
import { describe, groupOfKind } from '../model/rule-catalog';
import type { RuleGraph } from '../model/rule-graph';
import { emptyRule, hasUnpublished, type AutomationRule } from '../model/rule';
import { ruleStatus } from '../model/rule-status';
import {
  RuleEditor,
  type RuleSaveOutcome,
  type RuleSaveRequest,
} from './RuleEditor';
import { VirtualButtonsSection } from './VirtualButtonsSection';
import './automation.css';

const refreshInterval = 3000;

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

/** 新建立的連動在清單下方編輯，捲到看得見的位置 */
const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });

/** 控制目標目錄；操作人員沒有完整的設備清單，依各頁畫面快照取得名稱與狀態文字。 */
function useCatalog(viewOnly: boolean) {
  const [site] = useState(siteInfo);
  const screens = useQueries({
    queries: viewOnly
      ? site.enabledSubsystems.flatMap(({ id }) => {
          const pages = site.pagesOf(id).map((page) => page.id);
          return pages.length ? [pageScreensQuery(id, pages, true)] : [];
        })
      : [],
  });
  const buttons = useQuery(buttonsQuery).data;
  const groups = useQuery(groupsQuery).data;
  const alarmGroups = useAlarmGroups().data;
  const version = screens.map(({ data }) => data ?? 0).join();
  return useMemo(() => {
    // 畫面快照、虛擬按鍵、控制群組或警報群組到達後重建
    void [version, buttons, groups, alarmGroups];
    return loadCatalog();
  }, [version, buttons, groups, alarmGroups]);
}

/** 連動頁：規則清單與選取規則的編輯。 */
export function AutomationRules({
  editing,
  initialRuleId,
  history,
}: {
  editing: boolean;
  /** 清單下方的開關紀錄（由組合處提供，取自操作紀錄） */
  history?: ReactNode;
  /** 一開始選取的規則（例如從虛擬按鍵建立連動後跳過來） */
  initialRuleId?: string;
}) {
  const client = useQueryClient();
  const list = useQuery({ ...rulesQuery, refetchInterval: refreshInterval });
  const master = useQuery({
    ...automationSwitchQuery,
    refetchInterval: refreshInterval,
  });
  const session = useQuery(sessionQuery).data;
  const grants = useQuery(grantsQuery).data;
  // 工程人員與有「開關連動」權的帳號（含連動總開關）
  const canToggle =
    !!grants &&
    (grants.fullAccess || !!grants.switches?.includes('automationSwitch'));
  const fromServer = useServerEquipment(session);
  const catalog = useCatalog(!!session && fromServer);
  const [pending, setPending] = useState<readonly AutomationRule[]>([]);
  const [selected, setSelected] = useState(initialRuleId);
  const [createdId, setCreatedId] = useState<string>();
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<{ id: string; text: string }>();
  // 他人改過的規則重新讀取後，編輯畫面整個換成伺服器的內容
  const [reloads, setReloads] = useState(0);
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      Promise.all(
        [
          rulesQuery.queryKey,
          automationSwitchQuery.queryKey,
          ['operation-log'],
          ['control-targets'],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });

  const stored = list.data ?? [];
  const rules: readonly AutomationRule[] = [
    ...stored,
    ...pending.filter(({ id }) => !stored.some((item) => item.id === id)),
  ];
  const rule = rules.find(({ id }) => id === selected) ?? rules[0];
  // 固定目前開啟的規則：清單依名稱排序，改名或他人新增時不可換掉編輯中的規則
  if (list.data && rule && rule.id !== selected) setSelected(rule.id);
  const paused = master.data?.paused ?? false;

  /** 送出寫入；失敗時在該規則旁顯示原因，並回傳錯誤 */
  async function send(id: string, action: () => Promise<unknown>) {
    setFailure(undefined);
    setNotice('');
    try {
      await write.mutateAsync(action);
      return undefined;
    } catch (error) {
      setFailure({ id, text: ruleFailure(error) });
      if (isStale(error)) {
        setPending((items) => items.filter((item) => item.id !== id));
        setReloads((count) => count + 1);
      }
      return { error };
    } finally {
      // 已存到伺服器的新規則改由清單提供
      const saved = client.getQueryData(rulesQuery.queryKey) ?? [];
      setPending((items) =>
        items.filter(({ id }) => !saved.some((item) => item.id === id)),
      );
    }
  }

  async function setEnabled(target: AutomationRule, enabled: boolean) {
    const failed = await send(target.id, () =>
      setRuleEnabled(target.id, target.revision ?? 0, enabled),
    );
    if (!failed)
      setNotice(
        `${currentActor()} 已${enabled ? '啟用' : '停用'}「${target.name}」，已寫入操作紀錄。`,
      );
  }

  async function switchAll(next: boolean) {
    if (next && !window.confirm('暫停所有連動？暫停期間所有規則都不會執行。'))
      return;
    const failed = await send('', () => setAutomationPaused(next));
    if (!failed)
      setNotice(
        `${currentActor()} 已${next ? '暫停所有連動' : '恢復所有連動'}，已寫入操作紀錄。`,
      );
  }

  async function save(
    target: AutomationRule,
    { name, graph, publish, revision, unsaved }: RuleSaveRequest,
  ): Promise<RuleSaveOutcome> {
    const failed = await send(target.id, async () => {
      const saved = unsaved
        ? await saveRuleDraft(target.id, revision, name, graph)
        : revision;
      if (publish) await publishRule(target.id, saved);
    });
    return { done: !failed, problems: publishProblems(failed?.error) };
  }

  /** 從虛擬按鍵建立：先存成草稿，再選取供編輯 */
  async function createDraft(created: AutomationRule) {
    const failed = await send(created.id, () =>
      saveRuleDraft(created.id, 0, created.name, created.draft),
    );
    if (failed) return;
    setCreatedId(created.id);
    setSelected(created.id);
  }

  async function remove(target: AutomationRule) {
    if (target.revision) {
      const failed = await send(target.id, () =>
        deleteRule(target.id, target.revision ?? 0),
      );
      if (failed) return;
    }
    setPending((items) => items.filter((item) => item.id !== target.id));
    setSelected(undefined);
  }

  return (
    <div className="automation">
      <VirtualButtonsSection
        editing={editing}
        rules={stored}
        onCreateRule={(created) => void createDraft(created)}
      />
      {!list.data ? (
        list.isError ? (
          <LoadError
            what="連動規則"
            error={list.error}
            onRetry={() => void list.refetch()}
          />
        ) : (
          <LoadingBlock what="連動規則" minHeight={200} />
        )
      ) : (
        <>
          <section className="panel">
            <div className="automation__head">
              <h2>連動規則</h2>
              {editing && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    const next = emptyRule(`新連動 ${rules.length + 1}`);
                    setPending([...pending, next]);
                    setCreatedId(next.id);
                    setSelected(next.id);
                  }}
                >
                  ＋ 新增連動
                </button>
              )}
            </div>
            <div
              className="automation__master"
              data-paused={paused || undefined}
            >
              {!master.data ? (
                <span>
                  連動總開關：{master.isError ? '無法讀取' : '讀取中'}
                </span>
              ) : canToggle ? (
                <label>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!paused}
                    disabled={write.isPending}
                    onChange={(event) => void switchAll(!event.target.checked)}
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
            {failure && <p role="alert">{failure.text}</p>}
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
                  const status = ruleStatus(item, {
                    paused,
                    // 操作人員的目錄只含部分設備，不在畫面上判斷對象
                    invalid:
                      !!session?.canEngineer &&
                      !!item.published?.nodes.some(
                        ({ config }) =>
                          config.kind === 'action' &&
                          !targetValid(catalog, config.pointId, config.arming),
                      ),
                  });
                  return (
                    <tr
                      key={item.id}
                      data-selected={item.id === rule?.id || undefined}
                    >
                      <td>
                        {!item.published ? (
                          <small title="發布後才能啟用">—</small>
                        ) : canToggle ? (
                          <input
                            type="checkbox"
                            role="switch"
                            aria-label={`啟用「${item.name}」`}
                            checked={item.enabled}
                            disabled={write.isPending}
                            onChange={(event) =>
                              void setEnabled(item, event.target.checked)
                            }
                          />
                        ) : (
                          <small>{item.enabled ? '啟用' : '停用'}</small>
                        )}
                      </td>
                      <th scope="row">
                        <button
                          type="button"
                          className="link-button"
                          aria-pressed={item.id === rule?.id}
                          onClick={() => setSelected(item.id)}
                        >
                          {item.name}
                        </button>
                      </th>
                      <td>{summary(catalog, item.draft, 'input')}</td>
                      <td>{summary(catalog, item.draft, 'action')}</td>
                      <td>
                        <span
                          className="automation__status"
                          data-status={status.text}
                        >
                          {status.text}
                        </span>
                        {status.note && <small>{status.note}</small>}
                      </td>
                      <td>{timeText(item.lastTriggered)}</td>
                      <td>
                        {!item.published
                          ? '草稿'
                          : hasUnpublished(item)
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
            {history}
          </section>
          {rule && (
            <div ref={rule.id === createdId ? reveal : undefined}>
              <RuleEditor
                key={`${rule.id}:${reloads}`}
                catalog={catalog}
                rule={rule}
                readOnly={!editing}
                canToggle={canToggle}
                busy={write.isPending}
                onSave={(request) => save(rule, request)}
                onEnabled={(enabled) => void setEnabled(rule, enabled)}
                onDelete={() => void remove(rule)}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

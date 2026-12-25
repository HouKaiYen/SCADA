import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { grantsQuery, sessionQuery } from '@/features/auth';
import { useServerEquipment } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { automationSwitchQuery, rulesQuery } from '../api/rule-api';
import { useControlCatalog } from '../hooks/use-control-catalog';
import { useRuleWrites } from '../hooks/use-rule-writes';
import { emptyRule, type AutomationRule } from '../model/rule';
import { MasterSwitch } from './MasterSwitch';
import { RuleEditor } from './RuleEditor';
import { RuleTable } from './RuleTable';
import { VirtualButtonsSection } from './VirtualButtonsSection';
import './automation.css';

const refreshInterval = 3000;

/** 新建立的連動在清單下方編輯，捲到看得見的位置 */
const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });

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
  const catalog = useControlCatalog(!!session && fromServer);
  const [selected, setSelected] = useState(initialRuleId);
  const [createdId, setCreatedId] = useState<string>();
  const {
    pending,
    add,
    notice,
    failure,
    reloads,
    busy,
    setEnabled,
    switchAll,
    save,
    createDraft,
    remove,
  } = useRuleWrites({
    onCreated: (id) => {
      setCreatedId(id);
      setSelected(id);
    },
    onRemoved: () => setSelected(undefined),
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
                    add(next);
                    setCreatedId(next.id);
                    setSelected(next.id);
                  }}
                >
                  ＋ 新增連動
                </button>
              )}
            </div>
            <MasterSwitch
              state={master}
              canToggle={canToggle}
              busy={busy}
              notice={notice}
              onPause={(next) => void switchAll(next)}
            />
            {failure && <p role="alert">{failure.text}</p>}
            <p className="hint">
              當輸入（點位、警報、時段）符合條件時自動控制其他設備；條件解除時可自動復原。手動、排程與連動的控制以最後一次為準。
            </p>
            <RuleTable
              catalog={catalog}
              rules={rules}
              selectedId={rule?.id}
              paused={paused}
              canEngineer={!!session?.canEngineer}
              canToggle={canToggle}
              busy={busy}
              onSelect={setSelected}
              onEnabledChange={(item, enabled) =>
                void setEnabled(item, enabled)
              }
            />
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
                busy={busy}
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

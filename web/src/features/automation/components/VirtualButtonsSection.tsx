import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { siteInfo } from '@/features/equipment';
import {
  buttonsQuery,
  buttonTargetId,
  deleteButton,
  saveButton,
  virtualFailure,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { emptyRule, type AutomationRule } from '../model/rule';
import { fromForm } from '../model/rule-graph';
import {
  VirtualButtonForm,
  type VirtualButtonDraft,
} from './VirtualButtonForm';
import { VirtualButtonTable } from './VirtualButtonTable';

/**
 * 虛擬按鍵管理：建立按鍵、選類型與顯示位置，並一鍵建立「按下時」的連動。
 * 按鍵也會出現在排程與連動的對象清單（名稱前綴「虛擬按鍵－」）。
 */
export function VirtualButtonsSection({
  editing,
  rules,
  onCreateRule,
}: {
  editing: boolean;
  rules: readonly AutomationRule[];
  /** 把新建立的連動存成草稿並選取它 */
  onCreateRule: (rule: AutomationRule) => void;
}) {
  const site = siteInfo();
  type SubsystemId = Parameters<typeof site.pagesOf>[0];
  const pagesOf = (id: string) => site.pagesOf(id as SubsystemId);
  const client = useQueryClient();
  const list = useQuery(buttonsQuery);
  const buttons = list.data ?? [];
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      client.invalidateQueries({ queryKey: buttonsQuery.queryKey }),
  });
  const firstSubsystem = site.enabledSubsystems[0]?.id ?? 'lighting';
  const placementFor = (subsystemId: string) => ({
    scope: 'page' as const,
    pageId: pagesOf(subsystemId)[0]?.id ?? '',
  });
  const blank = (): VirtualButtonDraft => ({
    id: crypto.randomUUID(),
    revision: 0,
    name: '',
    kind: 'button',
    subsystemId: firstSubsystem,
    placement: placementFor(firstSubsystem),
  });
  const [draft, setDraft] = useState<VirtualButtonDraft>();

  const duplicate =
    draft &&
    buttons.some(
      (item) =>
        item.id !== draft.id &&
        item.subsystemId === draft.subsystemId &&
        item.name.trim() === draft.name.trim(),
    );

  async function save() {
    if (!draft || !draft.name.trim() || duplicate) return;
    const saved = { ...draft, name: draft.name.trim() };
    await write
      .mutateAsync(() => saveButton(saved))
      .then(
        () => setDraft(undefined),
        // 原因顯示在下方
        () => undefined,
      );
  }

  function createRule(button: VirtualButton) {
    const target = buttonTargetId(button.id);
    const rule = emptyRule(
      button.kind === 'switch'
        ? `「${button.name}」開／關時`
        : `按下「${button.name}」時`,
    );
    const created = {
      ...rule,
      draft: fromForm(
        {
          when: {
            type: 'group',
            op: 'and',
            items: [{ type: 'point', pointId: target, op: 'eq', value: 1 }],
          },
          sustain: 0,
          offDelay: 0,
          actions: [],
        },
        () => crypto.randomUUID(),
      ),
    };
    onCreateRule(created);
  }

  const pages = draft ? pagesOf(draft.subsystemId) : [];

  return (
    <section className="panel virtual-buttons-admin">
      <div className="automation__head">
        <h2>虛擬按鍵</h2>
        {editing && !draft && (
          <button
            type="button"
            onClick={() => {
              write.reset();
              setDraft(blank());
            }}
          >
            ＋ 新增虛擬按鍵
          </button>
        )}
      </div>
      <p className="hint">
        放在圖控上的按鍵，按下後觸發連動；可選只在某一頁出現，或子系統所有頁面共用。排程與連動的對象也能選它（「虛擬按鍵－名稱」），連動動作也能選「群組－名稱」，一次控制「控制群組」分頁裡挑好的設備。
      </p>
      {draft && (
        <VirtualButtonForm
          draft={draft}
          subsystems={site.enabledSubsystems}
          pages={pages}
          duplicate={duplicate}
          busy={write.isPending}
          placementFor={placementFor}
          onChange={setDraft}
          onSave={() => void save()}
          onCancel={() => {
            write.reset();
            setDraft(undefined);
          }}
        />
      )}
      {write.isError && (
        <p role="alert" className="field-error">
          {virtualFailure(write.error)}
        </p>
      )}
      {!list.data ? (
        <p>{list.isError ? '無法讀取虛擬按鍵，稍後會再試。' : '讀取中…'}</p>
      ) : buttons.length === 0 ? (
        <p>尚無虛擬按鍵。</p>
      ) : (
        <VirtualButtonTable
          site={site}
          buttons={buttons}
          rules={rules}
          editing={editing}
          busy={write.isPending}
          onCreateRule={createRule}
          onEdit={(button) => {
            write.reset();
            setDraft(button);
          }}
          onDelete={(button) =>
            write.mutate(() => deleteButton(button.id, button.revision))
          }
        />
      )}
    </section>
  );
}

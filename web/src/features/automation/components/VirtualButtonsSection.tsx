import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { siteInfo } from '@/features/equipment';
import {
  buttonsQuery,
  buttonTargetId,
  deleteButton,
  placementText,
  saveButton,
  virtualFailure,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { emptyRule, type AutomationRule } from '../model/rule';
import { fromForm, type RuleGraph } from '../model/rule-graph';

type Draft = Omit<VirtualButton, 'state' | 'canPress'>;

const usesButton = (graph: RuleGraph | undefined, targetId: string) =>
  !!graph?.nodes.some(
    ({ config }) => config.kind === 'point' && config.pointId === targetId,
  );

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
  const blank = (subsystemId: string = firstSubsystem): Draft => ({
    id: crypto.randomUUID(),
    revision: 0,
    name: '',
    kind: 'button',
    subsystemId,
    placement: {
      scope: 'page',
      pageId: pagesOf(subsystemId)[0]?.id ?? '',
    },
  });
  const [draft, setDraft] = useState<Draft>();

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
        <div className="virtual-buttons-admin__form">
          <label>
            名稱
            <input
              value={draft.name}
              maxLength={20}
              aria-invalid={duplicate || !draft.name.trim()}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
          </label>
          <label>
            類型
            <select
              value={draft.kind}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  kind: event.target.value as VirtualButton['kind'],
                })
              }
            >
              <option value="button">按鈕（按一下執行一次）</option>
              <option value="switch">開關（開與關各自觸發）</option>
            </select>
          </label>
          <label>
            子系統
            <select
              value={draft.subsystemId}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  subsystemId: event.target.value,
                  placement: blank(event.target.value).placement,
                })
              }
            >
              {site.enabledSubsystems.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            顯示位置
            <select
              value={
                draft.placement.scope === 'page' ? draft.placement.pageId : '*'
              }
              onChange={(event) =>
                setDraft({
                  ...draft,
                  placement:
                    event.target.value === '*'
                      ? { scope: 'subsystem' }
                      : { scope: 'page', pageId: event.target.value },
                })
              }
            >
              <option value="*">子系統所有頁面（共用）</option>
              {pages.map(({ id, name }) => (
                <option key={id} value={id}>
                  只在 {name}
                </option>
              ))}
            </select>
          </label>
          <div className="virtual-buttons-admin__actions">
            <button
              type="button"
              className="primary"
              disabled={!draft.name.trim() || duplicate || write.isPending}
              onClick={() => void save()}
            >
              儲存
            </button>
            <button
              type="button"
              onClick={() => {
                write.reset();
                setDraft(undefined);
              }}
            >
              取消
            </button>
            {duplicate && (
              <span role="alert" className="field-error">
                同一子系統已有同名按鍵
              </span>
            )}
          </div>
        </div>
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
        <table className="automation__table">
          <thead>
            <tr>
              <th scope="col">名稱</th>
              <th scope="col">類型</th>
              <th scope="col">子系統</th>
              <th scope="col">顯示位置</th>
              <th scope="col">連動</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {buttons.map((button) => {
              const target = buttonTargetId(button.id);
              const used = rules.filter(
                (rule) =>
                  usesButton(rule.published, target) ||
                  usesButton(rule.draft, target),
              );
              const active = used.filter(
                (rule) => rule.enabled && usesButton(rule.published, target),
              ).length;
              return (
                <tr key={button.id}>
                  <td>{button.name}</td>
                  <td>{button.kind === 'switch' ? '開關' : '按鈕'}</td>
                  <td>{site.subsystemName(button.subsystemId)}</td>
                  <td>{placementText(button, site)}</td>
                  <td>
                    {used.length === 0
                      ? '尚未建立'
                      : `${used.length} 條（啟用 ${active}）`}
                  </td>
                  <td className="virtual-buttons-admin__row-actions">
                    {editing && (
                      <>
                        <button
                          type="button"
                          onClick={() => createRule(button)}
                        >
                          ＋ 建立{button.kind === 'switch' ? '開／關' : '按下'}
                          時的連動
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            write.reset();
                            setDraft(button);
                          }}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          disabled={write.isPending}
                          onClick={() => {
                            if (
                              window.confirm(`刪除虛擬按鍵「${button.name}」？`)
                            )
                              write.mutate(() =>
                                deleteButton(button.id, button.revision),
                              );
                          }}
                        >
                          刪除
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

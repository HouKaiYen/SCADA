import { useState } from 'react';
import { siteInfo } from '@/features/equipment';
import {
  buttonTargetId,
  loadButtons,
  placementText,
  saveButtons,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { emptyRule, loadRules, saveRules } from '../api/rule-store';
import { fromForm } from '../model/rule-graph';
import { rulesOf } from '../model/virtual-button-run';

type Draft = Omit<VirtualButton, 'id'>;

/**
 * 【畫面範例】虛擬按鍵管理：建立按鍵、選類型與顯示位置，並一鍵建立「按下時」的連動。
 * 按鍵也會出現在排程與連動的對象清單（名稱前綴「虛擬按鍵－」）。
 */
export function VirtualButtonsSection({
  editing,
  onOpenRule,
}: {
  editing: boolean;
  /** 建立連動後切到「連動」分頁並選取這條規則 */
  onOpenRule: (ruleId: string) => void;
}) {
  const [rules] = useState(loadRules);
  const site = siteInfo();
  type SubsystemId = Parameters<typeof site.pagesOf>[0];
  const pagesOf = (id: string) => site.pagesOf(id as SubsystemId);
  const [buttons, setButtons] = useState(loadButtons);
  const firstSubsystem = site.enabledSubsystems[0]?.id ?? 'lighting';
  const blank = (subsystemId: string = firstSubsystem): Draft => ({
    name: '',
    kind: 'button',
    subsystemId,
    placement: {
      scope: 'page',
      pageId: pagesOf(subsystemId)[0]?.id ?? '',
    },
  });
  const [draft, setDraft] = useState<Draft>();
  const [editingId, setEditingId] = useState<string>();

  function persist(next: VirtualButton[]) {
    setButtons(next);
    saveButtons(next);
  }
  const duplicate =
    draft &&
    buttons.some(
      (item) =>
        item.id !== editingId &&
        item.subsystemId === draft.subsystemId &&
        item.name.trim() === draft.name.trim(),
    );

  function save() {
    if (!draft || !draft.name.trim() || duplicate) return;
    if (editingId)
      persist(
        buttons.map((item) =>
          item.id === editingId ? { ...draft, id: editingId } : item,
        ),
      );
    else persist([...buttons, { ...draft, id: crypto.randomUUID() }]);
    setDraft(undefined);
    setEditingId(undefined);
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
    saveRules([...loadRules(), created]);
    onOpenRule(created.id);
  }

  const pages = draft ? pagesOf(draft.subsystemId) : [];

  return (
    <section className="panel virtual-buttons-admin">
      <div className="automation__head">
        <h2>虛擬按鍵（範例）</h2>
        {editing && !draft && (
          <button type="button" onClick={() => setDraft(blank())}>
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
              onChange={(event) => setDraft(blank(event.target.value))}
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
              disabled={!draft.name.trim() || duplicate}
              onClick={save}
            >
              儲存
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(undefined);
                setEditingId(undefined);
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
      {buttons.length === 0 ? (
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
              const used = rules.filter((rule) =>
                (rule.published ?? rule.draft).nodes.some(
                  ({ config }) =>
                    config.kind === 'point' &&
                    config.pointId === buttonTargetId(button.id),
                ),
              );
              const active = rulesOf(rules, button).length;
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
                            setEditingId(button.id);
                            setDraft({
                              name: button.name,
                              kind: button.kind,
                              subsystemId: button.subsystemId,
                              placement: button.placement,
                            });
                          }}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            persist(
                              buttons.filter(({ id }) => id !== button.id),
                            )
                          }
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

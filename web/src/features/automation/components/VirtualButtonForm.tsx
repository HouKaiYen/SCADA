import { PageSave } from '@/shared/ui';
import type { siteInfo } from '@/features/equipment';
import type { VirtualButton } from '@/features/virtual-buttons';

export type VirtualButtonDraft = Omit<VirtualButton, 'state' | 'canPress'>;

/** 新增或編輯一個虛擬按鍵。 */
export function VirtualButtonForm({
  draft,
  subsystems,
  pages,
  duplicate,
  busy,
  placementFor,
  onChange,
  onSave,
  onCancel,
}: {
  draft: VirtualButtonDraft;
  subsystems: ReturnType<typeof siteInfo>['enabledSubsystems'];
  /** 所選子系統的頁面 */
  pages: readonly { id: string; name: string }[];
  /** 同一子系統已有同名按鍵 */
  duplicate?: boolean;
  busy: boolean;
  /** 換子系統時的預設顯示位置 */
  placementFor: (subsystemId: string) => VirtualButtonDraft['placement'];
  onChange: (next: VirtualButtonDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="virtual-buttons-admin__form">
      <label>
        名稱
        <input
          value={draft.name}
          maxLength={20}
          aria-invalid={duplicate || !draft.name.trim()}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
      </label>
      <label>
        類型
        <select
          value={draft.kind}
          onChange={(event) =>
            onChange({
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
            onChange({
              ...draft,
              subsystemId: event.target.value,
              placement: placementFor(event.target.value),
            })
          }
        >
          {subsystems.map(({ id, name }) => (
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
            onChange({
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
        <PageSave
          dirty
          saving={busy}
          blocked={
            duplicate
              ? '同一子系統已有同名按鍵'
              : !draft.name.trim() && '請填寫按鍵名稱。'
          }
          onSave={onSave}
        />
        <button type="button" onClick={onCancel}>
          取消
        </button>
        {duplicate && (
          <span role="alert" className="field-error">
            同一子系統已有同名按鍵
          </span>
        )}
      </div>
    </div>
  );
}

import { confirmAction, PageSave } from '@/shared/ui';
import { hasUnpublished, type AutomationRule } from '../model/rule';

/** 儲存草稿、發布、啟停與刪除。 */
export function RuleEditorActions({
  rule,
  name,
  unsaved,
  blocked,
  busy,
  canToggle,
  status,
  onSave,
  onEnabled,
  onDelete,
}: {
  rule: AutomationRule;
  name: string;
  unsaved: boolean;
  /** 有問題待處理，不能發布 */
  blocked: boolean;
  busy: boolean;
  canToggle: boolean;
  status: string;
  onSave: (publish: boolean) => unknown;
  onEnabled: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  return (
    <div className="rule-editor__actions">
      <PageSave
        label="儲存草稿"
        dirty={unsaved}
        saving={busy}
        blocked={!name.trim() && '請填寫規則名稱。'}
        status={status}
        onSave={() => onSave(false)}
        action={{
          label: '發布',
          disabled:
            blocked || !name.trim() || (!unsaved && !hasUnpublished(rule)),
          onClick: () => onSave(true),
        }}
      />
      {rule.published && canToggle && (
        <label>
          <input
            type="checkbox"
            checked={rule.enabled}
            disabled={busy}
            onChange={(event) => onEnabled(event.target.checked)}
          />
          啟用
        </label>
      )}
      <button
        type="button"
        className="danger"
        disabled={busy}
        onClick={async () => {
          if (
            await confirmAction({
              action: '刪除',
              message: `刪除連動規則「${rule.name}」？`,
              danger: true,
            })
          )
            onDelete();
        }}
      >
        刪除
      </button>
    </div>
  );
}

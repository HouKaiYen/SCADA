import { confirmAction } from '@/shared/ui';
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
  onSave: (publish: boolean) => void;
  onEnabled: (enabled: boolean) => void;
  onDelete: () => void;
}) {
  return (
    <div className="rule-editor__actions">
      <button
        type="button"
        disabled={!unsaved || busy || !name.trim()}
        onClick={() => onSave(false)}
      >
        儲存草稿
      </button>
      <button
        type="button"
        className="primary"
        disabled={
          blocked || busy || !name.trim() || (!unsaved && !hasUnpublished(rule))
        }
        onClick={() => onSave(true)}
      >
        發布
      </button>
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
      <output aria-live="polite">{status}</output>
    </div>
  );
}

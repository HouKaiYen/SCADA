import { useRef, type ReactNode } from 'react';
import { PageSave } from '@/shared/ui';
import './address.css';

/** 模組清單的欄數，表單與展開的內容橫跨整列。 */
export const moduleColumns = 6;

/** 通訊模組清單中的一列表單：欄位、儲存與取消，下方可接說明與問題。 */
export function ModuleFormRow({
  saving,
  adding = false,
  onSubmit,
  onCancel,
  children,
  notes,
}: {
  saving?: boolean;
  adding?: boolean;
  onSubmit: (again: boolean) => void;
  onCancel: () => void;
  children: ReactNode;
  notes?: ReactNode;
}) {
  const continuing = useRef(false);
  return (
    <tr className="module-form">
      <td colSpan={moduleColumns}>
        <form
          inert={saving}
          className="module-form-fields"
          onKeyDown={(event) => {
            if (
              !adding ||
              event.key !== 'Enter' ||
              !(event.target instanceof HTMLInputElement) ||
              event.target.type === 'file'
            )
              return;
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            if (event.repeat || saving) return;
            const button = event.currentTarget.querySelector<HTMLButtonElement>(
              'button:not([type]),button[type="submit"]',
            );
            if (!button || button.disabled) return;
            continuing.current = true;
            try {
              event.currentTarget.requestSubmit(button);
            } finally {
              continuing.current = false;
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving) onSubmit(continuing.current);
          }}
        >
          {children}
          <PageSave dirty beside saving={saving} />
          <button type="button" disabled={saving} onClick={onCancel}>
            取消
          </button>
          {adding && (
            <small className="hint">
              按 Enter 儲存並繼續新增，按「儲存」展開位址。
            </small>
          )}
          {notes && <div className="module-form-notes">{notes}</div>}
        </form>
      </td>
    </tr>
  );
}

import type { ReactNode } from 'react';
import { PageSave } from '@/shared/ui';
import './address.css';

/** 模組清單的欄數，表單與展開的內容橫跨整列。 */
export const moduleColumns = 6;

/** 通訊模組清單中的一列表單：欄位、儲存與取消，下方可接說明與問題。 */
export function ModuleFormRow({
  saving,
  onSubmit,
  onCancel,
  children,
  notes,
}: {
  saving?: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
  notes?: ReactNode;
}) {
  return (
    <tr className="module-form">
      <td colSpan={moduleColumns}>
        <form
          className="module-form-fields"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
          <PageSave dirty beside saving={saving} />
          <button type="button" onClick={onCancel}>
            取消
          </button>
          {notes && <div className="module-form-notes">{notes}</div>}
        </form>
      </td>
    </tr>
  );
}

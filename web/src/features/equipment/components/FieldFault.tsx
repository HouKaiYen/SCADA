import type { ReactNode } from 'react';
import type { PointProblem } from '../api/equipment-source';

/** 伺服器拒絕的欄位：內容標成紅色，並在旁邊以對話框寫出原因；沒有問題時照常顯示內容。 */
export function FieldFault({
  problems,
  field,
  children,
}: {
  problems: readonly PointProblem[];
  /** 伺服器回報的欄位名稱；同一區塊對應多個欄位時可傳陣列 */
  field: string | readonly string[];
  children: ReactNode;
}) {
  const names = typeof field === 'string' ? [field] : field;
  const own = problems.filter(
    (item) => item.field !== undefined && names.includes(item.field),
  );
  // 有無問題都用同一個外層元素：換成片段會讓 React 重建輸入框，輸入第一個字後就失去焦點
  if (own.length === 0) return <div className="field-slot">{children}</div>;
  return (
    <div className="field-slot field-fault" data-invalid>
      {children}
      <div className="field-bubble" role="alert">
        {own.map((item) => item.message).join('；')}
      </div>
    </div>
  );
}

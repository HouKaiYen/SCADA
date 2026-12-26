import type { ReactNode } from 'react';
import './analysis-split.css';

/** 分析頁共用版面：左側選擇條件，右側呈現數據，盡量在一個畫面內看完。 */
export function AnalysisSplit({
  side,
  busy,
  children,
}: {
  side: ReactNode;
  /** 右側仍是上一次的內容 */
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="analysis-split">
      <aside className="panel analysis-split__side" aria-label="選擇條件">
        {side}
      </aside>
      <div className="analysis-split__main" aria-busy={busy}>
        {children}
      </div>
    </div>
  );
}

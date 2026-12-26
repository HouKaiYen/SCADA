import type { ReactNode } from 'react';
import './analysis-split.css';

/** 分析頁共用版面：左側選擇條件，右側呈現數據，盡量在一個畫面內看完。 */
export function AnalysisSplit({
  side,
  sideLabel = '選擇條件',
  busy,
  children,
}: {
  side: ReactNode;
  /** 左側的無障礙名稱 */
  sideLabel?: string;
  /** 右側仍是上一次的內容 */
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="analysis-split">
      <aside className="panel analysis-split__side" aria-label={sideLabel}>
        {side}
      </aside>
      <div className="analysis-split__main" aria-busy={busy}>
        {children}
      </div>
    </div>
  );
}

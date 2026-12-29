import { useRef, type ReactNode, type RefObject } from 'react';
import { PlanLegend, type LegendItem } from '@/shared/floor-plan';
import type { SitePage } from '@/features/site';
import { useWheelPaging } from '../hooks/use-wheel-paging';
import './graphics.css';

export function GraphicFloorRail({
  pages,
  selectedId,
  onSelect,
  holders,
  wheelArea,
  onEdge,
}: {
  /** 清單由下到上 */
  pages: readonly SitePage[];
  selectedId: string;
  onSelect: (floor: SitePage) => void;
  /** 他人正在編輯的頁面與編輯者 */
  holders?: Readonly<Record<string, string>>;
  /** 滾輪可換頁的範圍；省略時只有這份清單 */
  wheelArea?: RefObject<HTMLElement | null>;
  /** 已在清單頭尾仍繼續滾動；1 為往下，-1 為往上 */
  onEdge?: (direction: 1 | -1) => void;
}) {
  const rail = useRef<HTMLElement>(null);
  // 畫面由上到下的順序
  const ordered = [...pages].reverse();
  const turnPage = (direction: 1 | -1) => {
    const index = ordered.findIndex(({ id }) => id === selectedId) + direction;
    const next = ordered[index];
    if (!next) {
      onEdge?.(direction);
      return;
    }
    onSelect(next);
    // 頁面多到清單需要捲動時，讓選到的頁面保持看得見
    const buttons = rail.current?.querySelectorAll('button');
    buttons?.item(index).scrollIntoView({ block: 'nearest' });
  };
  useWheelPaging({ list: rail, area: wheelArea, onStep: turnPage });
  return (
    <nav className="graphic-floor-rail" aria-label="頁面" ref={rail}>
      <h2 title="滾動滑鼠滾輪可切換頁面">頁面</h2>
      <ul>
        {ordered.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-pressed={item.id === selectedId}
              onClick={() => onSelect(item)}
            >
              {item.name}
              {holders?.[item.id] && (
                <small className="edit-lock-badge">
                  {holders[item.id]}編輯中
                </small>
              )}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** 子系統圖控的共用版面：工具列與本頁圖例在平面圖上方，側邊面板在旁。 */
export function GraphicBoard({
  toolbar,
  legend,
  side,
  children,
}: {
  toolbar?: ReactNode;
  legend: readonly LegendItem[];
  side?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="graphic-board">
      <div className="graphic-toolbar">
        {toolbar}
        <PlanLegend items={legend} />
      </div>
      <div className="graphic-board__body">
        <div className="graphic-stage">
          <div className="panel">{children}</div>
        </div>
        {side && <div className="graphic-side">{side}</div>}
      </div>
    </div>
  );
}

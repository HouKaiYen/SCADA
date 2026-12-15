import type { ReactNode } from 'react';
import { StatusMarker, iconMarker } from '@/shared/ui/StatusMarker';
import type { IconKind, IconState } from '@/shared/floor-plan/types';
import type { SiteFloor } from '@/features/site/site-floors';
import './preview-graphics.css';

export type LegendItem = {
  kind: IconKind;
  state: IconState;
  label: string;
  alarm?: boolean;
  disarmed?: boolean;
};

export function GraphicFloorRail({
  floors,
  selectedId,
  onSelect,
}: {
  /** 清單由下到上 */
  floors: readonly SiteFloor[];
  selectedId: string;
  onSelect: (floor: SiteFloor) => void;
}) {
  return (
    <nav className="graphic-floor-rail" aria-label="頁面">
      <h2>頁面</h2>
      <ul>
        {[...floors].reverse().map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-pressed={item.id === selectedId}
              onClick={() => onSelect(item)}
            >
              {item.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function GraphicLegend({ items }: { items: readonly LegendItem[] }) {
  return (
    <details className="graphic-legend">
      <summary>本頁圖例</summary>
      <div className="panel graphic-legend__card">
        <ul className="legend">
          {items.map(({ label, alarm, disarmed, kind, state }) => (
            <li className="graphic-legend-item" key={label}>
              <StatusMarker
                {...iconMarker({ kind, state }, { alarm })}
                disarmed={disarmed}
              />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

/** 子系統圖控的共用版面：工具列、本頁圖例、平面圖與側邊面板。 */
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
        {legend.length > 0 && <GraphicLegend items={legend} />}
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

import type { ReactNode } from 'react';
import { StatusMarker, iconMarker } from '../../shared/ui/StatusMarker';
import type { IconKind, IconState } from '../../shared/floor-plan/types';
import { previewFloors } from './devices/preview-floor';
import './preview-graphics.css';

export type LegendItem = {
  kind: IconKind;
  state: IconState;
  label: string;
  alarm?: boolean;
  disarmed?: boolean;
};

export function GraphicFloorRail({
  floor,
  onSelect,
}: {
  floor: number;
  onSelect: (floor: number) => void;
}) {
  return (
    <nav className="graphic-floor-rail" aria-label="樓層">
      <h2>樓層</h2>
      <ul>
        {[...previewFloors].reverse().map((level) => (
          <li key={level}>
            <button
              type="button"
              aria-pressed={floor === level}
              onClick={() => onSelect(level)}
            >
              {level}F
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
        <GraphicLegend items={legend} />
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

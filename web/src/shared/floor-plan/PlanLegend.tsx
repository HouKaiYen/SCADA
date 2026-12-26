import type { ReactNode } from 'react';
import { iconMarker, StatusMarker } from './StatusMarker';
import type { AlarmAcknowledgement, IconKind, IconState } from './types';
import './plan-legend.css';

/** 以設備圖示說明的圖例項目，狀態與圖面上的標記相同。 */
export type LegendItem = {
  kind: IconKind;
  state: IconState;
  label: string;
  alarm?: AlarmAcknowledgement;
  offline?: boolean;
  disabled?: boolean;
  disarmed?: boolean;
};

/** 不是設備圖示的圖例項目，例如照明的燈具範圍。 */
export type LegendSymbol = { symbol: ReactNode; label: string };

function IconSymbol({
  item: { kind, state, alarm, offline, disabled, disarmed },
}: {
  item: LegendItem;
}) {
  return (
    <StatusMarker
      {...iconMarker(
        { kind, state },
        {
          ...(alarm && { alarm: true, acknowledgement: alarm }),
          ...(offline && { offline }),
          ...(disabled && { disabled }),
        },
      )}
      disarmed={disarmed}
    />
  );
}

/** 平面圖上方的圖例：直接顯示、太長時換行。各畫面只提供項目。 */
export function PlanLegend({
  items,
}: {
  items: readonly (LegendItem | LegendSymbol)[];
}) {
  if (items.length === 0) return null;
  return (
    <ul className="plan-legend" aria-label="本頁圖例">
      {items.map((item) => (
        <li className="plan-legend__item" key={item.label}>
          {'symbol' in item ? item.symbol : <IconSymbol item={item} />}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

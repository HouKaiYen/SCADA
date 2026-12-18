import {
  groupByEquipment,
  type LightingDimmer,
  type LightingSwitch,
} from '../model/lighting';
import { DimmerControl } from './LightingDimmers';
import { LightingSwitchRow } from './LightingSwitchRow';

/**
 * 照明設備卡片：同一台設備的開關（含狀態圖示）與調光放在同一張卡片，
 * 卡片標題為設備名稱。滑過開關可在圖面標示控制範圍（由呼叫端處理）。
 */
export function LightingEquipmentCards({
  switches,
  dimmers,
  previewed,
  onToggle,
  onDim,
  onEnter,
  onLeave,
  onTouch,
  onFocus,
  onBlur,
}: {
  switches: readonly LightingSwitch[];
  dimmers: readonly LightingDimmer[];
  previewed?: string;
  onToggle: (id: string, on: boolean) => void;
  onDim: (id: string, value: number) => void;
  onEnter?: (id: string) => void;
  onLeave?: () => void;
  onTouch?: (id: string) => void;
  onFocus?: (id: string) => void;
  onBlur?: () => void;
}) {
  return (
    <div className="lighting-preview__cards">
      {groupByEquipment(switches, dimmers).map((group) => (
        <section
          className="lighting-preview__card"
          key={group.equipmentId}
          aria-label={group.equipment}
        >
          <h4>{group.equipment}</h4>
          {group.switches.map((item) => (
            <LightingSwitchRow
              key={item.id}
              item={item}
              compact
              previewed={previewed === item.id}
              onToggle={onToggle}
              onEnter={onEnter}
              onLeave={onLeave}
              onTouch={onTouch}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          ))}
          {group.dimmers.map((dimmer) => (
            <DimmerControl
              key={dimmer.id}
              dimmer={dimmer}
              onSet={onDim}
              compact
            />
          ))}
        </section>
      ))}
    </div>
  );
}

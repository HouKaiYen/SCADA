import {
  groupByEquipment,
  type LightingDimmer,
  type LightingSwitch,
} from '../model/lighting';
import { DimmerControl } from './LightingDimmers';
import { LightingSwitchRow } from './LightingSwitchRow';

/** 只有分開顯示狀態或只顯示狀態的設備，標題列才有整體狀態標籤；只綁開關時開關本身就是狀態。 */
const hasChip = ({ separateStatus, statusOnly }: LightingSwitch) =>
  separateStatus || statusOnly;
const chipState = ({ online, on }: LightingSwitch) =>
  !online ? 'offline' : on ? 'on' : 'off';
const chipText = ({ online, on }: LightingSwitch) =>
  !online ? '離線' : on ? '亮' : '滅';

export const cardId = (equipmentId: string) => `lighting-card-${equipmentId}`;

/**
 * 照明設備卡片：同一台設備的開關（含狀態圖示）與調光放在同一張卡片，
 * 卡片標題為設備名稱。滑過或點選卡片時，圖面標示它的控制範圍（由呼叫端處理）；
 * 圖面上滑過或點選範圍時，對應的卡片同樣標示。
 */
export function LightingEquipmentCards({
  switches,
  dimmers,
  colorTemps = [],
  previewedEquipment,
  selectedEquipment,
  onToggle,
  onDim,
  onEnter,
  onLeave,
  onTouch,
  onSelect,
  onFocus,
  onBlur,
}: {
  switches: readonly LightingSwitch[];
  dimmers: readonly LightingDimmer[];
  /** 【範例】色溫；沒有設定色溫的設備沒有 */
  colorTemps?: readonly LightingDimmer[];
  /** 正在標示範圍的設備（滑過、聚焦或點選固定） */
  previewedEquipment?: string;
  /** 點選固定的設備 */
  selectedEquipment?: string;
  onToggle: (id: string, on: boolean) => void;
  onDim: (id: string, value: number) => void;
  onEnter?: (equipmentId: string) => void;
  onLeave?: () => void;
  onTouch?: (equipmentId: string) => void;
  onSelect?: (equipmentId: string) => void;
  onFocus?: (switchId: string) => void;
  onBlur?: () => void;
}) {
  return (
    <div className="lighting-preview__cards">
      {groupByEquipment(switches, dimmers).map((group) => {
        const first = group.switches[0];
        const hasRange = group.switches.length > 0;
        return (
          <section
            className="lighting-preview__card"
            id={cardId(group.equipmentId)}
            key={group.equipmentId}
            aria-label={group.equipment}
            data-previewed={
              (hasRange && previewedEquipment === group.equipmentId) ||
              undefined
            }
            data-selected={selectedEquipment === group.equipmentId || undefined}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse' && hasRange)
                onEnter?.(group.equipmentId);
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === 'mouse') onLeave?.();
            }}
            onPointerDown={(event) => {
              if (event.pointerType === 'touch' && hasRange)
                onTouch?.(group.equipmentId);
            }}
            onClick={(event) => {
              // 點在開關、滑桿、檔位按鈕上是操作設備，不是固定範圍
              if ((event.target as HTMLElement).closest('button, input, label'))
                return;
              if (hasRange) onSelect?.(group.equipmentId);
            }}
          >
            <div className="lighting-preview__card-head">
              <h4>
                {hasRange ? (
                  <button
                    type="button"
                    className="lighting-preview__card-title"
                    aria-pressed={selectedEquipment === group.equipmentId}
                    title="點一下固定顯示這台設備的控制範圍，再點一下取消"
                    onClick={() => onSelect?.(group.equipmentId)}
                  >
                    {group.equipment}
                  </button>
                ) : (
                  group.equipment
                )}
              </h4>
              {first && hasChip(first) && (
                <span
                  className="lighting-preview__chip"
                  data-state={chipState(first)}
                >
                  {chipText(first)}
                </span>
              )}
            </div>
            {group.switches.map((item) => (
              <LightingSwitchRow
                key={item.id}
                item={item}
                compact
                onToggle={onToggle}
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
            {colorTemps
              .filter(({ equipmentId }) => equipmentId === group.equipmentId)
              .map((temp) => (
                <DimmerControl
                  key={temp.id}
                  dimmer={temp}
                  onSet={onDim}
                  compact
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}

import type {
  Equipment,
  EquipmentData,
  LightingDimmer as LightingDimmerConfig,
} from '../model/equipment';
import { ColorTempConfigFields } from './ColorTempConfigFields';
import { LightingFunctionConfig } from './LightingFunctionConfig';
import './lighting-slots.css';
import { rangeLabel } from '../model/point-decoding';
import {
  lightingSlotLabel,
  slotPoint,
  withSlots,
  type LightingSlot,
} from '../model/lighting-slots';

const slots: readonly { slot: LightingSlot; mark: string; hint: string }[] = [
  {
    slot: 'switch',
    mark: '①',
    hint: '空的＝沒有開關；只綁這一格時同一位址當控制與狀態',
  },
  {
    slot: 'status',
    mark: '②',
    hint: '空的＝沒有狀態；只綁這一格時只顯示狀態，不能操作',
  },
  { slot: 'dimmer', mark: '③', hint: '空的＝沒有調光' },
  {
    slot: 'colorTemp',
    mark: '④',
    hint: '空的＝沒有色溫（可調色溫的燈具才需要）',
  },
];

const defaultSteps = [
  { value: 0, text: '關' },
  { value: 33, text: '低' },
  { value: 66, text: '中' },
  { value: 100, text: '亮' },
];

const defaultTempSteps = [
  { value: 0, text: '暖光', kelvin: 2700 },
  { value: 50, text: '自然', kelvin: 4000 },
  { value: 100, text: '冷光', kelvin: 6500 },
];

/**
 * 照明設備固定的四個功能格：① 開關控制 ② 狀態顯示 ③ 調光 ④ 色溫，各自綁一個通訊位址。
 * 沒綁的格子就是沒有該功能；其他點位（例如故障警報）放在下方的「其他點位」。
 */
export function LightingSlots({
  equipment: source,
  data,
  selectedPointId,
  message,
  onBind,
  onUnbind,
  onSelect,
  onChange,
}: {
  equipment: Equipment;
  data: EquipmentData;
  selectedPointId?: string;
  /** 綁定失敗的原因 */
  message?: string;
  onBind: (slot: LightingSlot, pointId?: string) => void;
  onUnbind: (slot: LightingSlot) => void;
  onSelect: (pointId: string) => void;
  onChange: (values: Partial<Equipment>) => void;
}) {
  const equipment = withSlots(source, data.points);
  const dimmer = equipment.lighting?.dimmer;
  const setDimmer = (next: LightingDimmerConfig | undefined) =>
    onChange({ lighting: { ...equipment.lighting, dimmer: next } });

  return (
    <fieldset className="lighting-slots">
      <legend>照明功能</legend>
      {message && (
        <p className="field-error" role="alert">
          ⚠ {message}
        </p>
      )}
      {slots.map(({ slot, mark, hint }) => {
        const point = slotPoint(equipment, data.points, slot);
        const address = data.addresses.find(
          ({ id }) => id === point?.addressId,
        );
        return (
          <div
            className="lighting-slot"
            key={slot}
            data-selected={point?.id === selectedPointId || undefined}
          >
            <strong>
              {mark} {lightingSlotLabel[slot]}
            </strong>
            {point && address ? (
              <button
                type="button"
                className="link-button"
                onClick={() => onSelect(point.id)}
              >
                {rangeLabel(point, data)}
              </button>
            ) : (
              <span className="hint">{hint}</span>
            )}
            <span className="lighting-slot__actions">
              <button type="button" onClick={() => onBind(slot, point?.id)}>
                {point ? '更換位址' : '綁定位址'}
              </button>
              {point && (
                <button
                  type="button"
                  aria-label={`清空${lightingSlotLabel[slot]}`}
                  onClick={() => onUnbind(slot)}
                >
                  清空
                </button>
              )}
            </span>
            {slot === 'dimmer' && point && (
              <LightingFunctionConfig
                label="調光"
                config={dimmer}
                defaults={{ min: 0, max: 100, steps: defaultSteps }}
                onChange={setDimmer}
              />
            )}
            {slot === 'colorTemp' && point && (
              <ColorTempConfigFields
                config={equipment.lighting?.colorTemp}
                defaults={{
                  min: 0,
                  max: 100,
                  kelvinMin: 2700,
                  kelvinMax: 6500,
                  steps: defaultTempSteps,
                }}
                onChange={(next) =>
                  onChange({
                    lighting: { ...equipment.lighting, colorTemp: next },
                  })
                }
              />
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

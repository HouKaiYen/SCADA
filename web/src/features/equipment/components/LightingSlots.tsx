import type { Equipment, EquipmentData, LightingDimmerConfig } from '../index';
import './lighting-slots.css';
import { rangeLabel } from '../model/equipment';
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
];

const defaultSteps = [
  { value: 0, text: '關' },
  { value: 33, text: '低' },
  { value: 66, text: '中' },
  { value: 100, text: '亮' },
];

/**
 * 照明設備固定的三個功能格：① 開關控制 ② 狀態顯示 ③ 調光，各自綁一個通訊位址。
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
  const dimmerPointId = dimmer?.pointId ?? '';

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
            {slot === 'dimmer' && (
              <div className="lighting-slot__config">
                <label>
                  調光方式
                  <select
                    value={dimmer?.mode ?? 'stepless'}
                    onChange={(event) =>
                      setDimmer(
                        event.target.value === 'steps'
                          ? {
                              mode: 'steps',
                              pointId: dimmerPointId,
                              steps: defaultSteps,
                            }
                          : {
                              mode: 'stepless',
                              pointId: dimmerPointId,
                              min: 0,
                              max: 100,
                            },
                      )
                    }
                  >
                    <option value="stepless">無段（滑桿）</option>
                    <option value="steps">按鍵（幾個檔位）</option>
                  </select>
                </label>
                {(!dimmer || dimmer.mode === 'stepless') && (
                  <div className="lighting-slot__range">
                    <label>
                      最小值
                      <input
                        type="number"
                        value={dimmer?.mode === 'stepless' ? dimmer.min : 0}
                        onChange={(event) =>
                          setDimmer({
                            mode: 'stepless',
                            pointId: dimmerPointId,
                            min: Number(event.target.value),
                            max: dimmer?.mode === 'stepless' ? dimmer.max : 100,
                          })
                        }
                      />
                    </label>
                    <label>
                      最大值
                      <input
                        type="number"
                        value={dimmer?.mode === 'stepless' ? dimmer.max : 100}
                        onChange={(event) =>
                          setDimmer({
                            mode: 'stepless',
                            pointId: dimmerPointId,
                            min: dimmer?.mode === 'stepless' ? dimmer.min : 0,
                            max: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                )}
                {dimmer?.mode === 'steps' && (
                  <div className="lighting-slot__steps">
                    {dimmer.steps.map((step, index) => (
                      <div className="lighting-slot__step" key={index}>
                        <label>
                          檔位名稱
                          <input
                            value={step.text}
                            onChange={(event) =>
                              setDimmer({
                                ...dimmer,
                                steps: dimmer.steps.map((item, at) =>
                                  at === index
                                    ? { ...item, text: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          寫入值
                          <input
                            type="number"
                            value={step.value}
                            onChange={(event) =>
                              setDimmer({
                                ...dimmer,
                                steps: dimmer.steps.map((item, at) =>
                                  at === index
                                    ? {
                                        ...item,
                                        value: Number(event.target.value),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          aria-label={`移除檔位 ${step.text}`}
                          disabled={dimmer.steps.length <= 2}
                          onClick={() =>
                            setDimmer({
                              ...dimmer,
                              steps: dimmer.steps.filter(
                                (_, at) => at !== index,
                              ),
                            })
                          }
                        >
                          移除
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setDimmer({
                          ...dimmer,
                          steps: [...dimmer.steps, { value: 0, text: '' }],
                        })
                      }
                    >
                      ＋ 新增檔位
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

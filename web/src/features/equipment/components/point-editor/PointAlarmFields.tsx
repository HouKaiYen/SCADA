import type { ReactNode } from 'react';
import {
  applyAlarmDefaults,
  defaultAlarmText,
} from '@/features/equipment/model/alarm-defaults';
import {
  isNumeric,
  multiStates,
  type AlarmCondition,
  type AlarmLevel,
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { levels, siteInfo } from '@/features/equipment/model/point-shared';
import { withStates } from '@/features/equipment/model/with-states';
import { confirmAction } from '@/shared/ui';
import { StateAlarmFields } from './StateAlarmFields';
import type { PointLinks } from '@/features/equipment/model/point-links';
import '../equipment.css';

/**
 * 點位的警報設定：狀態文字或單位、產生警報、條件或門檻、等級、警報開關與警報文字。
 * 「設備與點位」的點位編輯器與「警報」的側邊欄共用。
 */
export function PointAlarmFields({
  point,
  data,
  onChange,
  afterTexts,
  links,
}: {
  point: Point;
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
  /** 接在狀態文字之後，例如點位編輯器的訊號反向 */
  afterTexts?: ReactNode;
  links: PointLinks;
}) {
  const site = siteInfo();
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  const numeric = isNumeric(decode);
  const states = multiStates(point);
  const equipment = data.equipment.find(({ id }) => id === point.equipmentId);

  function place(equipmentId: string) {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    return {
      floor: site.pageName(equipment?.pageId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  }
  function patch(values: Partial<Point>) {
    const next = applyAlarmDefaults(point, { ...point, ...values }, place);
    onChange({
      ...data,
      points: data.points.map((item) => (item.id === point.id ? next : item)),
    });
  }
  const patchAlarm = (values: Partial<Point['alarm']>) =>
    patch({ alarm: { ...point.alarm, ...values } });

  const armingField = (
    <>
      <label className="check-row">
        <input
          type="checkbox"
          checked={point.alarm.armingSwitch === true}
          onChange={async (event) => {
            const checked = event.target.checked;
            if (!checked && point.alarm.armingSwitch) {
              const warning = links.usageWarning(
                point.id,
                'arming',
                '取消警報開關',
              );
              if (
                warning &&
                !(await confirmAction({
                  action: '取消警報開關',
                  message: `${warning}
確定取消警報開關？`,
                }))
              )
                return;
            }
            patchAlarm({
              // 取消時存為 false，之後不再依圖示自動勾選
              armingSwitch: checked,
            });
          }}
        />
        提供警報開關
      </label>
      <p className="hint">
        卡片上會出現此點位的警報開關，可手動切換或排程（例如上班時間關閉）；關閉時照常顯示偵測狀態，但不產生警報。
      </p>
      {point.alarm.armingSwitch && links.controlSummary(point.id, true)}
    </>
  );

  return (
    <>
      {binary ? (
        <>
          <div className="field-pair">
            <label>
              值為 0 顯示
              <input
                value={point.offText}
                placeholder="例如 停止"
                onChange={(event) => patch({ offText: event.target.value })}
              />
            </label>
            <label>
              值為 1 顯示
              <input
                value={point.onText}
                placeholder="例如 運轉"
                onChange={(event) => patch({ onText: event.target.value })}
              />
            </label>
          </div>
          {afterTexts}
        </>
      ) : (
        numeric && (
          <label>
            單位
            <input
              value={point.unit}
              placeholder="例如 A、℃、%"
              onChange={(event) => patch({ unit: event.target.value })}
            />
          </label>
        )
      )}

      <fieldset className="alarm-fields">
        <legend>
          <label className="check-row">
            <input
              type="checkbox"
              checked={point.alarm.enabled}
              onChange={(event) =>
                patchAlarm({ enabled: event.target.checked })
              }
            />
            產生警報
          </label>
        </legend>
        {point.alarm.enabled && states && (
          <>
            <StateAlarmFields
              point={point}
              states={states}
              place={place(point.equipmentId)}
              onChange={(next) => patch({ decode: withStates(decode, next) })}
            />
            {armingField}
          </>
        )}
        {point.alarm.enabled && !states && (
          <>
            <div className="field-pair">
              <label>
                警報條件
                <select
                  value={point.alarm.condition}
                  onChange={(event) =>
                    patchAlarm({
                      condition: event.target.value as AlarmCondition,
                    })
                  }
                >
                  {binary && (
                    <>
                      <option value="on">
                        值為 1（{point.onText || '開'}）
                      </option>
                      <option value="off">
                        值為 0（{point.offText || '關'}）
                      </option>
                    </>
                  )}
                  {numeric && (
                    <>
                      <option value="high">高於</option>
                      <option value="low">低於</option>
                    </>
                  )}
                </select>
              </label>
              {numeric && (
                <label>
                  門檻{point.unit ? `（${point.unit}）` : ''}
                  <input
                    inputMode="decimal"
                    value={point.alarm.threshold}
                    onChange={(event) =>
                      patchAlarm({ threshold: event.target.value })
                    }
                  />
                </label>
              )}
              <label>
                等級
                <select
                  value={point.alarm.level}
                  onChange={(event) =>
                    patchAlarm({ level: event.target.value as AlarmLevel })
                  }
                >
                  {levels.map((level) => (
                    <option key={level}>{level}</option>
                  ))}
                </select>
              </label>
            </div>
            {armingField}
            <label>
              警報文字
              <input
                value={point.alarm.text}
                placeholder={defaultAlarmText(point, place(point.equipmentId))}
                onChange={(event) => patchAlarm({ text: event.target.value })}
              />
            </label>
            <p className="hint">
              警報時顯示：
              <strong>
                {point.alarm.text ||
                  defaultAlarmText(point, place(point.equipmentId))}
              </strong>
            </p>
          </>
        )}
        {point.alarm.enabled &&
          equipment &&
          links.alarmTargetField({ equipment, point, data, onChange })}
      </fieldset>
    </>
  );
}

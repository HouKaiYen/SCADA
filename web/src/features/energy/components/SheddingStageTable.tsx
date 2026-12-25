import { levels, type AlarmLevel } from '@/features/equipment';
import type { LoadSwitch } from '../api/demand-shedding';
import {
  activeStages,
  assignEquipment,
  chooseSwitch,
  unassignEquipment,
  updateStage,
  type LoadShedding,
} from '../model/load-shedding';
import { numberOf } from './number-input';

/** 各階段的預估卸載量、警報與設備群組。 */
export function SheddingStageTable({
  config,
  switches,
  controllable,
  nameOf,
  onChange,
}: {
  config: LoadShedding;
  switches: readonly LoadSwitch[];
  /** 可卸載的設備 */
  controllable: readonly { id: string; name: string }[];
  nameOf: (id: string) => string;
  onChange: (next: LoadShedding) => void;
}) {
  return (
    <table className="shedding__table">
      <thead>
        <tr>
          <th scope="col">階段</th>
          <th scope="col">預估卸載量（kW）</th>
          <th scope="col">警報等級</th>
          <th scope="col">警報文字</th>
          <th scope="col">設備群組</th>
        </tr>
      </thead>
      <tbody>
        {activeStages(config).map((stage, index) => (
          <tr key={index}>
            <th scope="row">第 {index + 1} 階段</th>
            <td>
              <input
                type="number"
                min={0}
                aria-label={`第 ${index + 1} 階段預估卸載量`}
                value={stage.estimatedKw ?? ''}
                onChange={(event) =>
                  onChange(
                    updateStage(config, index, {
                      estimatedKw: numberOf(event.target),
                    }),
                  )
                }
              />
            </td>
            <td>
              <select
                aria-label={`第 ${index + 1} 階段警報等級`}
                value={stage.alarmLevel}
                onChange={(event) =>
                  onChange(
                    updateStage(config, index, {
                      alarmLevel: event.target.value as AlarmLevel,
                    }),
                  )
                }
              >
                {levels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </td>
            <td>
              <input
                className="shedding__text"
                aria-label={`第 ${index + 1} 階段警報文字`}
                value={stage.alarmText}
                onChange={(event) =>
                  onChange(
                    updateStage(config, index, {
                      alarmText: event.target.value,
                    }),
                  )
                }
              />
            </td>
            <td>
              <ul className="shedding__devices">
                {stage.equipmentIds.map((id) => (
                  <li key={id}>
                    {nameOf(id)}
                    <SwitchChoice
                      name={nameOf(id)}
                      device={switches.find((item) => item.equipmentId === id)}
                      value={stage.switchPoints[id] ?? ''}
                      onChange={(pointId) =>
                        onChange(chooseSwitch(config, index, id, pointId))
                      }
                    />
                    <button
                      type="button"
                      aria-label={`從第 ${index + 1} 階段移除${nameOf(id)}`}
                      onClick={() =>
                        onChange(unassignEquipment(config, index, id))
                      }
                    >
                      ×
                    </button>
                  </li>
                ))}
                <li>
                  <select
                    aria-label={`第 ${index + 1} 階段加入設備`}
                    value=""
                    onChange={(event) =>
                      event.target.value &&
                      onChange(
                        assignEquipment(config, index, event.target.value),
                      )
                    }
                  >
                    <option value="">＋ 加入設備</option>
                    {controllable
                      .filter(({ id }) => !stage.equipmentIds.includes(id))
                      .map(({ id, name }) => {
                        const at = config.stages.findIndex((item) =>
                          item.equipmentIds.includes(id),
                        );
                        return (
                          <option key={id} value={id}>
                            {name}
                            {at >= 0 ? ` 目前在第 ${at + 1} 階段` : ''}
                          </option>
                        );
                      })}
                  </select>
                </li>
              </ul>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 卸載時要操作哪個點位；只有一個或能判斷時不需選擇。 */
function SwitchChoice({
  name,
  device,
  value,
  onChange,
}: {
  name: string;
  device: LoadSwitch | undefined;
  value: string;
  onChange: (pointId: string) => void;
}) {
  if (!device) return null;
  const { points, pointId } = device;
  if (points.length === 0)
    return <small className="shedding__warn">沒有可用的啟停點</small>;
  if (points.length === 1 && !value) return null;
  const automatic = points.find((point) => point.pointId === pointId);
  return (
    <select
      aria-label={`${name}的啟停點`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">
        {automatic ? `自動（${automatic.name}）` : '請選擇啟停點'}
      </option>
      {points.map((point) => (
        <option key={point.pointId} value={point.pointId}>
          {point.name}
        </option>
      ))}
    </select>
  );
}

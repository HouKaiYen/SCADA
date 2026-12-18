import type {
  Equipment,
  LightingConfig,
  LightingDimmerConfig,
  Point,
} from '../index';
import { canSwitch } from '../model/code-control';
import { hasOnOff } from '../model/simulation';

const defaultSteps = [
  { value: 0, text: '關' },
  { value: 33, text: '低' },
  { value: 66, text: '中' },
  { value: 100, text: '亮' },
];

/** 舊設備沒有照明功能設定時，開關控制預設為唯一可開關的點位。 */
function effectiveSwitch(equipment: Equipment, points: readonly Point[]) {
  if (equipment.lighting) return equipment.lighting.switchPointId;
  const controls = points.filter(canSwitch);
  return controls.length === 1 ? controls[0].id : undefined;
}

/**
 * 照明設備的功能綁定：① 開關控制 ② 狀態顯示 ③ 調光，各自選用設備下的點位。
 * 只綁①時同一點位當控制與狀態；①②都綁時各自設定；只綁②時只顯示狀態。
 */
export function LightingFunctions({
  equipment,
  points,
  onChange,
}: {
  equipment: Equipment;
  points: readonly Point[];
  onChange: (values: Partial<Equipment>) => void;
}) {
  const switchId = effectiveSwitch(equipment, points);
  const dimmer = equipment.lighting?.dimmer;
  const update = (values: Partial<LightingConfig>) =>
    onChange({
      lighting: {
        ...(equipment.lighting ?? { switchPointId: switchId }),
        ...values,
      },
    });
  const setDimmer = (next: LightingDimmerConfig | undefined) =>
    update({ dimmer: next });
  const dimmerPoints = points.filter(
    (point) => point.writable && point.id !== switchId,
  );
  const firstDimmerPoint = dimmerPoints[0]?.id ?? '';

  return (
    <fieldset className="lighting-functions">
      <legend>照明功能</legend>
      <label>
        ① 開關控制
        <select
          value={switchId ?? ''}
          onChange={(event) =>
            update({ switchPointId: event.target.value || undefined })
          }
        >
          <option value="">（不使用）</option>
          {points.filter(canSwitch).map((point) => (
            <option key={point.id} value={point.id}>
              {point.pointName || '（未命名）'}
            </option>
          ))}
        </select>
      </label>
      <label>
        ② 狀態顯示
        <select
          value={equipment.runPointId ?? ''}
          onChange={(event) =>
            onChange({ runPointId: event.target.value || undefined })
          }
        >
          <option value="">（不使用，以①的讀值顯示）</option>
          {points
            .filter((point) => !point.writable && hasOnOff(point))
            .map((point) => (
              <option key={point.id} value={point.id}>
                {point.pointName || '（未命名）'}
              </option>
            ))}
        </select>
      </label>
      <p className="hint">
        只選①：同一點位當控制與狀態。①②都選：各自設定。只選②：只顯示狀態，不能操作。
      </p>

      <label>
        ③ 調光
        <select
          value={dimmer?.mode ?? ''}
          onChange={(event) => {
            const mode = event.target.value;
            if (mode === 'stepless')
              setDimmer({
                mode,
                pointId: dimmer?.pointId ?? firstDimmerPoint,
                min: 0,
                max: 100,
              });
            else if (mode === 'steps')
              setDimmer({
                mode,
                pointId: dimmer?.pointId ?? firstDimmerPoint,
                steps: defaultSteps,
              });
            else setDimmer(undefined);
          }}
        >
          <option value="">（不使用）</option>
          <option value="stepless">無段（滑桿）</option>
          <option value="steps">按鍵（幾個檔位）</option>
        </select>
      </label>
      {dimmer && (
        <label>
          調光點位
          <select
            value={dimmer.pointId}
            onChange={(event) =>
              setDimmer({ ...dimmer, pointId: event.target.value })
            }
          >
            {dimmerPoints.length === 0 && (
              <option value="">（沒有可控制的點位）</option>
            )}
            {dimmerPoints.map((point) => (
              <option key={point.id} value={point.id}>
                {point.pointName || '（未命名）'}
              </option>
            ))}
          </select>
        </label>
      )}
      {dimmer?.mode === 'stepless' && (
        <div className="field-pair">
          <label>
            最小值
            <input
              type="number"
              value={dimmer.min}
              onChange={(event) =>
                setDimmer({ ...dimmer, min: Number(event.target.value) })
              }
            />
          </label>
          <label>
            最大值
            <input
              type="number"
              value={dimmer.max}
              onChange={(event) =>
                setDimmer({ ...dimmer, max: Number(event.target.value) })
              }
            />
          </label>
        </div>
      )}
      {dimmer?.mode === 'steps' && (
        <div className="lighting-functions__steps">
          {dimmer.steps.map((step, index) => (
            <div className="field-pair" key={index}>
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
                          ? { ...item, value: Number(event.target.value) }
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
                    steps: dimmer.steps.filter((_, at) => at !== index),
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
    </fieldset>
  );
}

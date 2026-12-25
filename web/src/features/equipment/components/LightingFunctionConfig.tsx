import type { LightingDimmer } from '../model/equipment';

type Steps = Extract<LightingDimmer, { mode: 'steps' }>['steps'];

/**
 * 調光與色溫共用的設定：無段（滑桿，設定最小與最大值）或按鍵（幾個檔位，各有名稱與寫入值）。
 * 沒綁位址就沒有該功能，這裡只在已選方式時顯示對應欄位。
 */
export function LightingFunctionConfig({
  label,
  config,
  defaults,
  onChange,
}: {
  label: string;
  config: LightingDimmer | undefined;
  defaults: {
    min: number;
    max: number;
    steps: Steps;
  };
  onChange: (next: LightingDimmer) => void;
}) {
  const pointId = config?.pointId ?? '';
  const stepless = (min: number, max: number): LightingDimmer => ({
    mode: 'stepless',
    pointId,
    min,
    max,
  });
  return (
    <div className="lighting-slot__config">
      <label>
        {label}方式
        <select
          value={config?.mode ?? 'stepless'}
          onChange={(event) =>
            onChange(
              event.target.value === 'steps'
                ? { mode: 'steps', pointId, steps: defaults.steps }
                : stepless(defaults.min, defaults.max),
            )
          }
        >
          <option value="stepless">無段（滑桿）</option>
          <option value="steps">按鍵（幾個檔位）</option>
        </select>
      </label>
      {(!config || config.mode === 'stepless') && (
        <div className="lighting-slot__range">
          <label>
            最小寫入值（＝ 0%）
            <input
              type="number"
              value={config?.mode === 'stepless' ? config.min : defaults.min}
              onChange={(event) =>
                onChange(
                  stepless(
                    Number(event.target.value),
                    config?.mode === 'stepless' ? config.max : defaults.max,
                  ),
                )
              }
            />
          </label>
          <label>
            最大寫入值（＝ 100%）
            <input
              type="number"
              value={config?.mode === 'stepless' ? config.max : defaults.max}
              onChange={(event) =>
                onChange(
                  stepless(
                    config?.mode === 'stepless' ? config.min : defaults.min,
                    Number(event.target.value),
                  ),
                )
              }
            />
          </label>
        </div>
      )}
      {config?.mode === 'steps' && (
        <div className="lighting-slot__steps">
          {config.steps.map((step, index) => (
            <div className="lighting-slot__step" key={index}>
              <label>
                檔位名稱
                <input
                  value={step.text}
                  onChange={(event) =>
                    onChange({
                      ...config,
                      steps: config.steps.map((item, at) =>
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
                    onChange({
                      ...config,
                      steps: config.steps.map((item, at) =>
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
                disabled={config.steps.length <= 2}
                onClick={() =>
                  onChange({
                    ...config,
                    steps: config.steps.filter((_, at) => at !== index),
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
              onChange({
                ...config,
                steps: [...config.steps, { value: 0, text: '' }],
              })
            }
          >
            ＋ 新增檔位
          </button>
        </div>
      )}
    </div>
  );
}

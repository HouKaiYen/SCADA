import type { ColorTempConfig } from '../model/equipment';

type Steps = Extract<ColorTempConfig, { mode: 'steps' }>['steps'];

/**
 * 色溫設定：寫入值與色溫一一對應。
 * 無段：寫入值範圍對應色溫範圍（例如 0–100 對應 2700–6500K），操作員拖曳滑桿時換算成寫入值；
 * 按鍵：每個檔位一個寫入值與一個色溫（例如 暖光、寫入 0、2700K）。
 */
export function ColorTempConfigFields({
  config,
  defaults,
  onChange,
}: {
  config: ColorTempConfig | undefined;
  defaults: {
    min: number;
    max: number;
    kelvinMin: number;
    kelvinMax: number;
    steps: Steps;
  };
  onChange: (next: ColorTempConfig) => void;
}) {
  const pointId = config?.pointId ?? '';
  const stepless = config?.mode === 'stepless' ? config : undefined;
  const range = {
    min: stepless?.min ?? defaults.min,
    max: stepless?.max ?? defaults.max,
    kelvinMin: stepless?.kelvinMin ?? defaults.kelvinMin,
    kelvinMax: stepless?.kelvinMax ?? defaults.kelvinMax,
  };
  const setRange = (patch: Partial<typeof range>) =>
    onChange({ mode: 'stepless', pointId, ...range, ...patch });
  const number =
    (key: keyof typeof range) => (event: { target: { value: string } }) =>
      setRange({ [key]: Number(event.target.value) });

  return (
    <div className="lighting-slot__config">
      <label>
        色溫方式
        <select
          value={config?.mode ?? 'stepless'}
          onChange={(event) =>
            onChange(
              event.target.value === 'steps'
                ? { mode: 'steps', pointId, steps: defaults.steps }
                : { mode: 'stepless', pointId, ...defaults },
            )
          }
        >
          <option value="stepless">無段（滑桿）</option>
          <option value="steps">按鍵（幾個檔位）</option>
        </select>
      </label>
      {config?.mode !== 'steps' && (
        <>
          <div className="lighting-slot__range">
            <label>
              最小寫入值
              <input type="number" value={range.min} onChange={number('min')} />
            </label>
            <label>
              最大寫入值
              <input type="number" value={range.max} onChange={number('max')} />
            </label>
          </div>
          <div className="lighting-slot__range">
            <label>
              最小寫入值對應色溫（K）
              <input
                type="number"
                value={range.kelvinMin}
                onChange={number('kelvinMin')}
              />
            </label>
            <label>
              最大寫入值對應色溫（K）
              <input
                type="number"
                value={range.kelvinMax}
                onChange={number('kelvinMax')}
              />
            </label>
          </div>
        </>
      )}
      {config?.mode === 'steps' && (
        <div className="lighting-slot__steps">
          {config.steps.map((step, index) => {
            const edit = (patch: Partial<Steps[number]>) =>
              onChange({
                ...config,
                steps: config.steps.map((item, at) =>
                  at === index ? { ...item, ...patch } : item,
                ),
              });
            return (
              <div
                className="lighting-slot__step lighting-slot__step--kelvin"
                key={index}
              >
                <label>
                  檔位名稱
                  <input
                    value={step.text}
                    onChange={(event) => edit({ text: event.target.value })}
                  />
                </label>
                <label>
                  寫入值
                  <input
                    type="number"
                    value={step.value}
                    onChange={(event) =>
                      edit({ value: Number(event.target.value) })
                    }
                  />
                </label>
                <label>
                  色溫（K）
                  <input
                    type="number"
                    value={step.kelvin}
                    onChange={(event) =>
                      edit({ kelvin: Number(event.target.value) })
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
            );
          })}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                steps: [...config.steps, { value: 0, text: '', kelvin: 4000 }],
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

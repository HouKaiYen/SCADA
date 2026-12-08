import { useEffect, useRef, useState } from 'react';

const sensors = [
  { id: 'temperature', label: '溫度', unit: '°C', lower: 24, upper: 27 },
  { id: 'humidity', label: '濕度', unit: '% RH', lower: 55, upper: 65 },
] as const;

type SensorId = (typeof sensors)[number]['id'];
type Readings = Partial<Record<SensorId, number>>;
type Threshold = { lower: number; upper: number };
export type HvacLinkage = {
  enabled: boolean;
  thresholds: Partial<Record<SensorId, Threshold>>;
};

const previewReadings: Partial<Record<number, Readings>> = {
  3: { temperature: 24.6, humidity: 56 },
  4: { temperature: 25.1 },
  5: { humidity: 61 },
};

export function getHvacLinkageFeedback(
  floor: number,
  linkage: HvacLinkage,
  running: boolean,
) {
  if (!linkage.enabled) return running;
  const thresholds = sensors.flatMap(({ id }) => {
    const value = previewReadings[floor]?.[id];
    const threshold = linkage.thresholds[id];
    return value === undefined || !threshold ? [] : [{ value, ...threshold }];
  });
  if (thresholds.some(({ value, upper }) => value >= upper)) return true;
  if (
    thresholds.length &&
    thresholds.every(({ value, lower }) => value <= lower)
  )
    return false;
  return running;
}

export function PreviewHvacEnvironment({
  floor,
  linkage,
  onApply,
}: {
  floor: number;
  linkage?: HvacLinkage;
  onApply: (settings: HvacLinkage) => void;
}) {
  const [message, setMessage] = useState<{ floor: number; text: string }>();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formRef.current?.reset();
  }, [floor]);
  const readings = previewReadings[floor];
  const activeSensors = sensors.filter(
    ({ id }) => readings?.[id] !== undefined,
  );

  return (
    <section className="panel wide hvac-environment" hidden={!readings}>
      <h2>溫濕度與空調連動</h2>
      <dl className="hvac-environment__readings">
        {sensors.map(({ id, label, unit }) => (
          <div key={id} hidden={readings?.[id] === undefined}>
            <dt>{label}</dt>
            <dd>
              {readings?.[id] === undefined
                ? ''
                : `${readings[id]}${id === 'temperature' ? ' ' : ''}${unit}`}
            </dd>
          </div>
        ))}
      </dl>
      <form
        ref={formRef}
        onChange={() => setMessage(undefined)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const thresholds: HvacLinkage['thresholds'] = {};
          for (const { id, label } of activeSensors) {
            const lower = Number(form.get(`${id}-lower`));
            const upper = Number(form.get(`${id}-upper`));
            if (lower >= upper) {
              setMessage({ floor, text: `${label}下限須小於上限。` });
              return;
            }
            thresholds[id] = { lower, upper };
          }
          onApply({ enabled: form.has('enabled'), thresholds });
          setMessage({ floor, text: '已套用本樓層的連動設定。' });
        }}
      >
        <label className="hvac-environment__enable">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={linkage?.enabled}
          />
          啟用自動連動
        </label>
        <p>任一讀值達上限時啟動；所有讀值降到下限時停止。其餘情況維持原狀。</p>
        <div className="hvac-environment__thresholds">
          {sensors.map(({ id, label, unit, lower, upper }) => (
            <fieldset
              key={id}
              hidden={readings?.[id] === undefined}
              disabled={readings?.[id] === undefined}
            >
              <legend>
                {label}（{unit}）
              </legend>
              <label>
                停止下限
                <input
                  name={`${id}-lower`}
                  required
                  type="number"
                  step="0.1"
                  min={id === 'humidity' ? 0 : undefined}
                  max={id === 'humidity' ? 100 : undefined}
                  defaultValue={linkage?.thresholds[id]?.lower ?? lower}
                />
              </label>
              <label>
                啟動上限
                <input
                  name={`${id}-upper`}
                  required
                  type="number"
                  step="0.1"
                  min={id === 'humidity' ? 0 : undefined}
                  max={id === 'humidity' ? 100 : undefined}
                  defaultValue={linkage?.thresholds[id]?.upper ?? upper}
                />
              </label>
            </fieldset>
          ))}
        </div>
        <button type="submit">套用連動設定</button>
        <output aria-live="polite">
          {message?.floor === floor ? message.text : ''}
        </output>
      </form>
    </section>
  );
}

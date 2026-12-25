import type { LoadShedding } from '../model/load-shedding';
import { numberOf } from './number-input';

type SharedKey =
  'contractKw' | 'threshold' | 'delaySec' | 'restoreBelow' | 'restoreDelaySec';

/** 所有階段共用的設定：契約容量、卸載門檻與延遲、復歸值與延遲。 */
const sharedFields: readonly {
  key: SharedKey;
  label: string;
  unit: string;
}[] = [
  { key: 'contractKw', label: '契約容量', unit: 'kW' },
  { key: 'threshold', label: '卸載門檻', unit: 'kW' },
  { key: 'delaySec', label: '卸載延遲', unit: '秒' },
  { key: 'restoreBelow', label: '復歸低於', unit: 'kW' },
  { key: 'restoreDelaySec', label: '復歸延遲', unit: '秒' },
];

export function SheddingSharedFields({
  config,
  onChange,
}: {
  config: LoadShedding;
  onChange: (next: LoadShedding) => void;
}) {
  return (
    <fieldset className="shedding__shared">
      <legend>契約容量與共用門檻（所有階段共用）</legend>
      {sharedFields.map(({ key, label, unit }) => (
        <label key={key}>
          {label}
          <input
            type="number"
            min={0}
            value={config[key] ?? ''}
            onChange={(event) =>
              onChange({ ...config, [key]: numberOf(event.target) })
            }
          />
          {unit}
        </label>
      ))}
    </fieldset>
  );
}

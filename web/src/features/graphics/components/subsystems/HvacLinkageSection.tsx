import { useState } from 'react';
import type { Point } from '@/features/equipment';
import {
  defaultThreshold,
  type HvacLinkage,
} from '@/features/graphics/model/subsystems/hvac-linkage';

/** 溫濕度連動設定；平時收合，只顯示是否啟用。 */
export function HvacLinkageSection({
  sources,
  targets,
  linkage,
  nameOf,
  onApply,
}: {
  sources: readonly Point[];
  targets: readonly Point[];
  linkage?: HvacLinkage;
  nameOf: (point: Point) => string;
  onApply: (linkage: HvacLinkage) => void;
}) {
  const [message, setMessage] = useState('');

  function apply(form: FormData) {
    const used = sources.filter(({ id }) => form.has(`use-${id}`));
    const enabled = form.has('enabled');
    if (enabled && !used.length) {
      setMessage('請至少勾選一個讀值。');
      return;
    }
    const thresholds = Object.fromEntries(
      used.map(({ id }) => [
        id,
        {
          lower: Number(form.get(`lower-${id}`)),
          upper: Number(form.get(`upper-${id}`)),
        },
      ]),
    );
    const invalid = used.find(
      ({ id }) => thresholds[id].lower >= thresholds[id].upper,
    );
    if (invalid) {
      setMessage(`${invalid.pointName}的停止下限須小於啟動上限。`);
      return;
    }
    onApply({ enabled, targetId: String(form.get('target')), thresholds });
    setMessage('已套用。');
  }

  return (
    <details className="panel hvac-linkage">
      <summary>
        溫濕度自動連動
        <small data-on={linkage?.enabled || undefined}>
          {linkage?.enabled ? '啟用中' : '未啟用'}
        </small>
      </summary>
      <form
        onChange={() => setMessage('')}
        onSubmit={(event) => {
          event.preventDefault();
          apply(new FormData(event.currentTarget));
        }}
      >
        <label className="hvac-linkage__check">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={linkage?.enabled}
          />
          啟用自動連動
        </label>
        <label>
          控制設備
          <select name="target" defaultValue={linkage?.targetId}>
            {targets.map((point) => (
              <option key={point.id} value={point.id}>
                {nameOf(point)}
              </option>
            ))}
          </select>
        </label>
        {sources.map((point) => {
          const { id, unit } = point;
          const { lower, upper } =
            linkage?.thresholds[id] ?? defaultThreshold(point);
          return (
            <fieldset key={id}>
              <legend>
                <label className="hvac-linkage__check">
                  <input
                    name={`use-${id}`}
                    type="checkbox"
                    defaultChecked={!linkage || id in linkage.thresholds}
                  />
                  {nameOf(point)}（{unit}）
                </label>
              </legend>
              <label>
                停止下限
                <input
                  name={`lower-${id}`}
                  type="number"
                  step="0.1"
                  required
                  defaultValue={lower}
                />
              </label>
              <label>
                啟動上限
                <input
                  name={`upper-${id}`}
                  type="number"
                  step="0.1"
                  required
                  defaultValue={upper}
                />
              </label>
            </fieldset>
          );
        })}
        <p>任一讀值達上限時啟動，全部降到下限時停止。</p>
        <button type="submit">套用連動設定</button>
        <output aria-live="polite">{message}</output>
      </form>
    </details>
  );
}

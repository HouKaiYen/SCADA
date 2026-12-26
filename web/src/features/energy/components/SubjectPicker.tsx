import type { Subject } from '../model/energy-analysis';

/** 左側勾選要看的表；顏色與右側的圖一致。 */
export function SubjectPicker({
  subjects,
  chosenIds,
  colorOf,
  onChange,
}: {
  subjects: readonly Subject[];
  chosenIds: readonly string[];
  /** 圖表以日期區分顏色時不標示 */
  colorOf?: (name: string) => string;
  onChange: (ids: readonly string[]) => void;
}) {
  return (
    <section aria-label="比較對象">
      <div className="analysis__row">
        <h3>比較對象</h3>
        <button
          type="button"
          onClick={() => onChange(subjects.map(({ id }) => id))}
        >
          全選
        </button>
        <button type="button" onClick={() => onChange([])}>
          全不選
        </button>
      </div>
      <div className="analysis__subjects">
        {subjects.map(({ id, name, virtual }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={chosenIds.includes(id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...chosenIds, id]
                    : chosenIds.filter((item) => item !== id),
                )
              }
            />
            {colorOf && (
              <span
                className="analysis__swatch"
                style={{ background: colorOf(name) }}
              />
            )}
            {name}
            {virtual && <small>虛擬</small>}
          </label>
        ))}
      </div>
    </section>
  );
}

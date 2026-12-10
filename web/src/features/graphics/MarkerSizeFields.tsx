import { defaultMarkerBaseSize } from '../../shared/floor-plan/marker-scale';

/** 標記大小：顯示目前與預設值，可恢復預設。 */
export function MarkerSizeFields({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <fieldset>
      <legend>標記大小</legend>
      <label htmlFor="marker-size">
        目前 {value}（預設 {defaultMarkerBaseSize}）
      </label>
      <input
        id="marker-size"
        type="range"
        min="32"
        max="96"
        step="4"
        value={value}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <button
        type="button"
        disabled={value === defaultMarkerBaseSize}
        onClick={() => onChange(defaultMarkerBaseSize)}
      >
        恢復預設大小
      </button>
      <small>套用到此子系統的所有頁面。</small>
    </fieldset>
  );
}
